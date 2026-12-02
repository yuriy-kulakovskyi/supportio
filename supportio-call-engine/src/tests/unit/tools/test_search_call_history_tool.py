import uuid

from src.application.tools.base import ToolContext
from src.application.tools.search_call_history_tool import (
    NO_CALLER_REPLY,
    NO_MATCH_REPLY,
    SearchCallHistoryTool,
)
from src.domain.entities.call import Call
from src.domain.entities.caller_profile import CallerProfile
from src.domain.value_objects.phone import E164Number
from src.tests.fakes import (
    FakeCallerProfileRepository,
    FakeCallRepository,
    embedding_at,
)
from src.tests.fakes.clock import NOW
from src.tests.fakes.services import call_history_service, caller_profile_service

CALLER = E164Number("+380509998877")
AGENT = uuid.uuid4()


def tool(
    calls: list[Call] | None = None, profiles: list[CallerProfile] | None = None
) -> SearchCallHistoryTool:
    return SearchCallHistoryTool(
        call_history_service(FakeCallRepository(calls)),
        caller_profile_service(FakeCallerProfileRepository(profiles)),
    )


def context(caller: E164Number | None = CALLER) -> ToolContext:
    return ToolContext(agent_id=AGENT, caller_number=caller)


def past_call(summary: str) -> Call:
    return Call(
        created_at=NOW,
        agent_id=AGENT,
        vapi_call_id=summary,
        caller_number=CALLER,
        summary=summary,
        embedding=embedding_at(0.1),
        ended_at=NOW,
    )


async def test_the_name_comes_first_then_the_latest_calls():
    profile = CallerProfile(
        agent_id=AGENT, caller_number=CALLER, name="Yuri", created_at=NOW
    )

    result = await tool([past_call("Asked about hours.")], [profile]).execute(
        context(), {"query": "what is my name"}
    )

    assert result.matched
    assert result.text == (
        "The caller's name is Yuri. On 2026-12-01: Asked about hours."
    )


async def test_at_most_the_latest_and_the_closest_call_are_returned():
    calls = [
        Call(
            created_at=NOW,
            agent_id=AGENT,
            vapi_call_id=f"call-{day}",
            caller_number=CALLER,
            summary=summary,
            embedding=embedding_at(similarity),
            ended_at=NOW.replace(day=day),
        )
        for day, summary, similarity in [
            (1, "About the refund.", 0.95),
            (2, "About opening hours.", 0.10),
            (3, "Said the call ended due to silence.", 0.10),
        ]
    ]

    result = await tool(calls).execute(context(), {"query": "refund"})

    assert result.text == (
        "On 2026-12-03: Said the call ended due to silence. "
        "On 2026-12-01: About the refund."
    )


async def test_a_known_name_is_enough_to_answer():
    profile = CallerProfile(
        agent_id=AGENT, caller_number=CALLER, name="Yuri", created_at=NOW
    )

    result = await tool(profiles=[profile]).execute(context(), {"query": ""})

    assert (result.text, result.matched) == ("The caller's name is Yuri.", True)


async def test_another_agents_profile_is_never_used():
    foreign = CallerProfile(
        agent_id=uuid.uuid4(), caller_number=CALLER, name="Yuri", created_at=NOW
    )

    result = await tool(profiles=[foreign]).execute(context(), {"query": "name"})

    assert (result.text, result.matched) == (NO_MATCH_REPLY, False)


async def test_a_withheld_number_cannot_be_looked_up():
    result = await tool().execute(context(caller=None), {"query": "name"})

    assert (result.text, result.matched) == (NO_CALLER_REPLY, False)
