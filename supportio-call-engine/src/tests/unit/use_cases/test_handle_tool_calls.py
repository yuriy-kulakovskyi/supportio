from typing import Any

from src.application.services.call_routing_service import CallRoutingService
from src.application.services.embedding_service import EmbeddingService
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
from src.application.use_cases.handle_tool_calls import (
    NO_AGENT_ERROR,
    HandleToolCallsCommand,
    HandleToolCallsUseCase,
    ToolCallCommand,
)
from src.application.use_cases.search_call_history import SearchCallHistoryUseCase
from src.application.use_cases.search_knowledge import SearchKnowledgeUseCase
from src.application.use_cases.search_resolved_cases import (
    SearchResolvedCasesUseCase,
)
from src.domain.entities.agent import Agent
from src.domain.entities.knowledge import Knowledge
from src.domain.entities.phone_number import PhoneNumber
from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.phone import E164Number
from src.tests.fakes import (
    FakeAgentRepository,
    FakeBottleneckRepository,
    FakeCallRepository,
    FakeEmbeddingProvider,
    FakeKnowledgeRepository,
    FakePhoneNumberRepository,
    embedding_at,
)

DIALLED = "+380671234567"
CALLER = "+380509998877"
ACME = BusinessSlug("acme")


class RecordingTool(Tool):
    """Answers with its own name and remembers every context it ran in."""

    def __init__(self, name: str, fail: bool = False) -> None:
        self._name = name
        self._fail = fail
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
        if self._fail:
            raise RuntimeError("database exploded")
        return ToolResult(f"answer from {self._name}")


def routed_agent(is_active: bool = True) -> tuple[Agent, FakeAgentRepository, FakePhoneNumberRepository]:
    agent = Agent(name="Bot", business_id=ACME, is_active=is_active)
    number = PhoneNumber(number=E164Number(DIALLED), agent_id=agent.id)
    return agent, FakeAgentRepository([agent]), FakePhoneNumberRepository([number])


def make_use_case(
    tools: list[Tool], agent_active: bool = True
) -> tuple[HandleToolCallsUseCase, Agent]:
    agent, agents, numbers = routed_agent(agent_active)
    use_case = HandleToolCallsUseCase(
        ToolRegistry(tools), CallRoutingService(numbers, agents)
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
    tools = [RecordingTool(n) for n in (KNOWLEDGE_TOOL, HISTORY_TOOL, RESOLVED_TOOL)]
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
    tool = RecordingTool(KNOWLEDGE_TOOL)

    for dialled, active in [("+380000000000", True), ("garbage", True), (None, True), (DIALLED, False)]:
        use_case, _ = make_use_case([tool], agent_active=active)

        outcomes = await use_case.execute(calls(KNOWLEDGE_TOOL, dialled=dialled))

        assert outcomes[0].error == NO_AGENT_ERROR, (dialled, active)
    assert tool.contexts == []


async def test_a_failing_tool_becomes_an_error_result_not_an_exception():
    use_case, _ = make_use_case(
        [RecordingTool(KNOWLEDGE_TOOL, fail=True), RecordingTool(HISTORY_TOOL)]
    )

    outcomes = await use_case.execute(calls(KNOWLEDGE_TOOL, HISTORY_TOOL))

    assert outcomes[0].error == "database exploded"
    assert outcomes[1].result == f"answer from {HISTORY_TOOL}"


async def test_real_tools_answer_through_the_whole_chain():
    """The three production tools, wired as the server wires them."""
    agent, agents, numbers = routed_agent()
    embeddings = EmbeddingService(FakeEmbeddingProvider())
    knowledge = FakeKnowledgeRepository(
        [
            Knowledge(
                agent_id=agent.id,
                content="Refunds take five business days.",
                embedding=embedding_at(0.9),
            )
        ]
    )
    registry = ToolRegistry(
        [
            SearchKnowledgeTool(SearchKnowledgeUseCase(knowledge, embeddings)),
            SearchCallHistoryTool(
                SearchCallHistoryUseCase(FakeCallRepository(), embeddings)
            ),
            SearchResolvedCasesTool(
                SearchResolvedCasesUseCase(FakeBottleneckRepository(), embeddings)
            ),
        ]
    )
    use_case = HandleToolCallsUseCase(registry, CallRoutingService(numbers, agents))

    outcomes = await use_case.execute(
        calls(KNOWLEDGE_TOOL, HISTORY_TOOL, RESOLVED_TOOL)
    )

    assert outcomes[0].result == "Refunds take five business days."
    # Nothing stored for the other two: each answers with its "no match" line.
    assert all(o.error is None and o.result for o in outcomes)
