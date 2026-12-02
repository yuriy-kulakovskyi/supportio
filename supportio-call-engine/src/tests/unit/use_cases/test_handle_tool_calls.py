import asyncio
import logging
import time
from typing import Any

from src.application.tools.base import Tool, ToolContext, ToolResult
from src.application.tools.registry import ToolRegistry
from src.application.tools.search_call_history_tool import (
    TOOL_NAME as HISTORY_TOOL,
)
from src.application.tools.search_call_history_tool import SearchCallHistoryTool
from src.application.tools.search_knowledge_tool import (
    TOOL_NAME as KNOWLEDGE_TOOL,
)
from src.application.tools.search_knowledge_tool import SearchKnowledgeTool
from src.application.tools.search_resolved_cases_tool import (
    TOOL_NAME as RESOLVED_TOOL,
)
from src.application.tools.search_resolved_cases_tool import SearchResolvedCasesTool
from src.application.use_cases import handle_tool_calls
from src.application.use_cases.handle_tool_calls import (
    NO_AGENT_ERROR,
    TOOL_ERROR_REPLY,
    TOOL_TIMEOUT_FALLBACK,
    HandleToolCallsCommand,
    HandleToolCallsUseCase,
    ToolCallCommand,
)
from src.domain.entities.agent import Agent
from src.domain.entities.knowledge import Knowledge
from src.domain.entities.phone_number import PhoneNumber
from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.phone import E164Number
from src.tests.fakes import (
    FakeAgentRepository,
    FakeKnowledgeRepository,
    FakePhoneNumberRepository,
    RecordingLogContext,
    embedding_at,
)
from src.tests.fakes.clock import NOW
from src.tests.fakes.services import (
    call_history_service,
    call_routing_service,
    caller_profile_service,
    knowledge_service,
    resolved_case_service,
)

DIALLED = "+380671234567"
CALLER = "+380509998877"
ACME = BusinessSlug("acme")


class RecordingTool(Tool):
    """Answers with its own name and remembers every context it ran in."""

    def __init__(self, name: str, fail: bool = False, delay: float = 0.0) -> None:
        self._name = name
        self._fail = fail
        self._delay = delay
        self.contexts: list[ToolContext] = []

    @property
    def name(self) -> str:
        return self._name

    @property
    def definition(self) -> dict[str, Any]:
        return {"type": "function", "function": {"name": self._name}}

    async def execute(
        self, context: ToolContext, arguments: dict[str, Any]
    ) -> ToolResult:
        self.contexts.append(context)
        if self._delay:
            await asyncio.sleep(self._delay)
        if self._fail:
            raise RuntimeError("database exploded")
        return ToolResult(f"answer from {self._name}")


def routed_agent(
    is_active: bool = True,
) -> tuple[Agent, FakeAgentRepository, FakePhoneNumberRepository]:
    agent = Agent(created_at=NOW, name="Bot", business_id=ACME, is_active=is_active)
    number = PhoneNumber(created_at=NOW, number=E164Number(DIALLED), agent_id=agent.id)
    return agent, FakeAgentRepository([agent]), FakePhoneNumberRepository([number])


def make_use_case(
    tools: list[Tool], agent_active: bool = True, **options: Any
) -> tuple[HandleToolCallsUseCase, Agent]:
    agent, agents, numbers = routed_agent(agent_active)
    use_case = HandleToolCallsUseCase(
        ToolRegistry(tools), call_routing_service(numbers, agents), **options
    )
    return use_case, agent


def calls(*names: str, dialled: str | None = DIALLED, caller: str | None = CALLER):
    return HandleToolCallsCommand(
        dialled_number=dialled,
        caller_number=caller,
        tool_calls=[
            ToolCallCommand(call_id=f"tc-{i}", tool_name=name, arguments={"query": "q"})
            for i, name in enumerate(names)
        ],
    )


async def test_each_call_is_routed_to_its_tool_in_order():
    tools: list[Tool] = [
        RecordingTool(n) for n in (KNOWLEDGE_TOOL, HISTORY_TOOL, RESOLVED_TOOL)
    ]
    use_case, _ = make_use_case(tools)

    outcomes = await use_case.execute(
        calls(RESOLVED_TOOL, KNOWLEDGE_TOOL, HISTORY_TOOL)
    )

    assert [(o.call_id, o.result, o.error) for o in outcomes] == [
        ("tc-0", f"answer from {RESOLVED_TOOL}", None),
        ("tc-1", f"answer from {KNOWLEDGE_TOOL}", None),
        ("tc-2", f"answer from {HISTORY_TOOL}", None),
    ]


async def test_tools_receive_the_agent_business_and_caller():
    tool = RecordingTool(KNOWLEDGE_TOOL)
    use_case, agent = make_use_case([tool])

    await use_case.execute(calls(KNOWLEDGE_TOOL))

    assert tool.contexts == [
        ToolContext(
            agent_id=agent.id, business_id=ACME, caller_number=E164Number(CALLER)
        )
    ]


async def test_malformed_caller_number_still_runs_the_tool_without_one():
    tool = RecordingTool(KNOWLEDGE_TOOL)
    use_case, _ = make_use_case([tool])

    outcomes = await use_case.execute(calls(KNOWLEDGE_TOOL, caller="not-a-number"))

    assert outcomes[0].error is None
    assert tool.contexts[0].caller_number is None


async def test_unknown_tool_is_an_error_result_and_the_rest_still_run():
    use_case, _ = make_use_case([RecordingTool(KNOWLEDGE_TOOL)])

    outcomes = await use_case.execute(calls("make_coffee", KNOWLEDGE_TOOL))

    assert outcomes[0].error == "Unknown function: make_coffee"
    assert outcomes[1].result == f"answer from {KNOWLEDGE_TOOL}"


async def test_unroutable_calls_get_the_no_agent_error():
    # Vapi reads the reply out, so the reason (unknown number, inactive agent,
    # ...) stays in the log and every caller hears the same line.
    tool = RecordingTool(KNOWLEDGE_TOOL)

    for dialled, active in [
        ("+380000000000", True),
        ("garbage", True),
        (None, True),
        (DIALLED, False),
    ]:
        use_case, _ = make_use_case([tool], agent_active=active)

        outcomes = await use_case.execute(calls(KNOWLEDGE_TOOL, dialled=dialled))

        assert outcomes[0].error == NO_AGENT_ERROR, (dialled, active)
    assert tool.contexts == []


async def test_an_agent_without_a_business_still_runs_its_tools():
    tool = RecordingTool(KNOWLEDGE_TOOL)
    agent, agents, numbers = routed_agent()
    agent.business_id = None
    use_case = HandleToolCallsUseCase(
        ToolRegistry([tool]), call_routing_service(numbers, agents)
    )

    outcomes = await use_case.execute(calls(KNOWLEDGE_TOOL))

    assert outcomes[0].error is None
    assert tool.contexts[0].business_id is None


async def test_a_failing_tool_becomes_an_error_result_not_an_exception():
    use_case, _ = make_use_case(
        [RecordingTool(KNOWLEDGE_TOOL, fail=True), RecordingTool(HISTORY_TOOL)]
    )

    outcomes = await use_case.execute(calls(KNOWLEDGE_TOOL, HISTORY_TOOL))

    # The exception text stays in the log; Vapi only gets the fixed line.
    assert outcomes[0].error == TOOL_ERROR_REPLY
    assert "exploded" not in outcomes[0].error
    assert outcomes[1].result == f"answer from {HISTORY_TOOL}"


async def test_a_slow_tool_gets_the_fallback_and_the_rest_still_run(
    caplog, monkeypatch
):
    # Alembic's fileConfig, run by the integration fixtures earlier in the
    # session, disables every logger that already exists -- this one included.
    monkeypatch.setattr(handle_tool_calls.logger, "disabled", False)
    use_case, _ = make_use_case(
        [RecordingTool(KNOWLEDGE_TOOL, delay=5.0), RecordingTool(HISTORY_TOOL)],
        tool_timeout_seconds=0.05,
    )

    started = time.monotonic()
    with caplog.at_level(logging.WARNING):
        outcomes = await use_case.execute(calls(KNOWLEDGE_TOOL, HISTORY_TOOL))
    elapsed = time.monotonic() - started

    # A result, not an error, so the assistant speaks it and moves on.
    assert (outcomes[0].result, outcomes[0].error) == (TOOL_TIMEOUT_FALLBACK, None)
    assert outcomes[1].result == f"answer from {HISTORY_TOOL}"
    # Cut off at the limit, not left to sleep for the full five seconds.
    assert elapsed < 1.0
    assert any(
        r.levelname == "WARNING" and KNOWLEDGE_TOOL in r.getMessage()
        for r in caplog.records
    )


async def test_a_tool_within_the_limit_is_unaffected():
    use_case, _ = make_use_case(
        [RecordingTool(KNOWLEDGE_TOOL, delay=0.01)], tool_timeout_seconds=1.0
    )

    outcomes = await use_case.execute(calls(KNOWLEDGE_TOOL))

    assert outcomes[0].result == f"answer from {KNOWLEDGE_TOOL}"


async def test_real_tools_answer_through_the_whole_chain():
    """The three production tools, wired as the server wires them."""
    agent, agents, numbers = routed_agent()
    knowledge = FakeKnowledgeRepository(
        [
            Knowledge(
                created_at=NOW,
                agent_id=agent.id,
                content="Refunds take five business days.",
                embedding=embedding_at(0.9),
            )
        ]
    )
    registry = ToolRegistry(
        [
            SearchKnowledgeTool(knowledge_service(knowledge)),
            SearchCallHistoryTool(call_history_service(), caller_profile_service()),
            SearchResolvedCasesTool(resolved_case_service()),
        ]
    )
    use_case = HandleToolCallsUseCase(registry, call_routing_service(numbers, agents))

    outcomes = await use_case.execute(
        calls(KNOWLEDGE_TOOL, HISTORY_TOOL, RESOLVED_TOOL)
    )

    assert outcomes[0].result == "Refunds take five business days."
    # Nothing stored for the other two: each answers with its "no match" line.
    assert all(o.error is None and o.result for o in outcomes)


async def test_routing_binds_the_agent_and_business_into_the_log_context():
    log_context = RecordingLogContext()
    use_case, agent = make_use_case(
        [RecordingTool(KNOWLEDGE_TOOL)], log_context=log_context
    )

    await use_case.execute(calls(KNOWLEDGE_TOOL))

    assert log_context.agent_ids == [agent.id]
    assert log_context.business_ids == [ACME]


async def test_an_unroutable_call_binds_nothing():
    log_context = RecordingLogContext()
    use_case, _ = make_use_case(
        [RecordingTool(KNOWLEDGE_TOOL)], agent_active=False, log_context=log_context
    )

    await use_case.execute(calls(KNOWLEDGE_TOOL))

    assert (log_context.agent_ids, log_context.business_ids) == ([], [])


async def test_an_agent_without_a_business_binds_only_the_agent():
    log_context = RecordingLogContext()
    agent, agents, numbers = routed_agent()
    agent.business_id = None
    use_case = HandleToolCallsUseCase(
        ToolRegistry([RecordingTool(KNOWLEDGE_TOOL)]),
        call_routing_service(numbers, agents),
        log_context=log_context,
    )

    await use_case.execute(calls(KNOWLEDGE_TOOL))

    assert (log_context.agent_ids, log_context.business_ids) == ([agent.id], [])


async def test_unparseable_arguments_are_logged_and_the_tool_still_runs(
    caplog, monkeypatch
):
    monkeypatch.setattr(handle_tool_calls.logger, "disabled", False)
    tool = RecordingTool(KNOWLEDGE_TOOL)
    use_case, _ = make_use_case([tool])
    command = HandleToolCallsCommand(
        dialled_number=DIALLED,
        tool_calls=[
            ToolCallCommand(
                call_id="tc-0", tool_name=KNOWLEDGE_TOOL, arguments_unparseable=True
            )
        ],
    )

    with caplog.at_level(logging.WARNING):
        outcomes = await use_case.execute(command)

    assert outcomes[0].result == f"answer from {KNOWLEDGE_TOOL}"
    assert f"Unparseable arguments for {KNOWLEDGE_TOOL}" in [
        r.getMessage() for r in caplog.records
    ]


def test_offers_the_definitions_of_its_tools():
    use_case, _ = make_use_case([RecordingTool(KNOWLEDGE_TOOL)])

    assert use_case.tool_definitions() == [
        {"type": "function", "function": {"name": KNOWLEDGE_TOOL}}
    ]
