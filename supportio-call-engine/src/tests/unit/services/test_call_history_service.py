import uuid

from src.application.services.call_history_service import DEFAULT_MIN_SIMILARITY
from src.domain.entities.call import Call
from src.domain.value_objects.phone import E164Number
from src.tests.fakes import FakeCallRepository, FakeEmbeddingProvider, embedding_at
from src.tests.fakes.clock import NOW
from src.tests.fakes.services import call_history_service

CALLER = E164Number("+380509998877")


def test_floor_is_unchanged():
    assert DEFAULT_MIN_SIMILARITY == 0.75


async def test_record_embeds_the_memory_text_of_a_recallable_call():
    provider = FakeEmbeddingProvider()
    calls = FakeCallRepository()

    call = await call_history_service(calls, provider).record(
        agent_id=uuid.uuid4(),
        vapi_call_id="call-1",
        caller_number=CALLER,
        transcript="Long transcript",
        summary="Refund is late.",
    )

    assert call.embedding is not None
    assert provider.document_texts == ["Refund is late."]
    assert calls.calls == {call.id: call}


async def test_search_embeds_the_query_and_applies_the_floor():
    agent_id = uuid.uuid4()
    provider = FakeEmbeddingProvider()
    calls = FakeCallRepository(
        [
            Call(
                created_at=NOW,
                agent_id=agent_id,
                vapi_call_id=name,
                caller_number=CALLER,
                summary=name,
                embedding=embedding_at(similarity),
            )
            for name, similarity in [
                ("close", DEFAULT_MIN_SIMILARITY + 0.01),
                ("far", DEFAULT_MIN_SIMILARITY - 0.01),
            ]
        ]
    )

    matches = await call_history_service(calls, provider).search(
        agent_id, CALLER, "my refund"
    )

    assert [m.call.summary for m in matches] == ["close"]
    assert provider.query_texts == ["my refund"]


def stored(
    agent_id: uuid.UUID,
    summary: str,
    similarity: float,
    day: int,
    caller: E164Number = CALLER,
) -> Call:
    return Call(
        created_at=NOW,
        agent_id=agent_id,
        vapi_call_id=summary,
        caller_number=caller,
        summary=summary,
        embedding=embedding_at(similarity),
        ended_at=NOW.replace(day=day),
    )


async def test_recall_always_includes_the_latest_calls_newest_first():
    # The failure seen on a real call: a summary ABOUT not remembering the
    # name ranks above the one that holds it, and crowds it out.
    agent_id = uuid.uuid4()
    calls = FakeCallRepository(
        [
            stored(agent_id, "Asked about delivery.", 0.80, day=1),
            stored(agent_id, "Yuri asked about working hours.", 0.10, day=2),
            stored(agent_id, "User asked whether the AI remembers names.", 0.95, day=3),
        ]
    )

    recalled = await call_history_service(calls).recall(
        agent_id, CALLER, "what is my name", limit=1
    )

    assert [c.summary for c in recalled] == [
        "User asked whether the AI remembers names.",
        "Yuri asked about working hours.",
    ]


async def test_recall_lists_a_call_found_both_ways_once():
    agent_id = uuid.uuid4()
    calls = FakeCallRepository([stored(agent_id, "Refund is late.", 0.95, day=1)])

    recalled = await call_history_service(calls).recall(agent_id, CALLER, "refund")

    assert [c.summary for c in recalled] == ["Refund is late."]


async def test_recall_with_a_blank_query_returns_the_latest_calls_alone():
    agent_id = uuid.uuid4()
    provider = FakeEmbeddingProvider()
    calls = FakeCallRepository(
        [stored(agent_id, f"call {day}", 0.9, day=day) for day in (1, 2, 3)]
    )

    recalled = await call_history_service(calls, provider).recall(
        agent_id, CALLER, "  "
    )

    assert [c.summary for c in recalled] == ["call 3", "call 2"]
    assert provider.query_texts == []


async def test_recall_skips_empty_calls_and_other_callers():
    agent_id = uuid.uuid4()
    empty = Call(
        created_at=NOW, agent_id=agent_id, vapi_call_id="empty", caller_number=CALLER
    )
    calls = FakeCallRepository(
        [
            stored(agent_id, "mine", 0.9, day=1),
            empty,
            stored(
                agent_id,
                "someone else's",
                0.99,
                day=2,
                caller=E164Number("+380631112233"),
            ),
        ]
    )

    recalled = await call_history_service(calls).recall(agent_id, CALLER, "q")

    assert [c.summary for c in recalled] == ["mine"]
