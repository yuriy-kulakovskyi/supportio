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
