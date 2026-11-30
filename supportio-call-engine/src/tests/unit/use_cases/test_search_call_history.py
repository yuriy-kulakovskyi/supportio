import uuid

from src.application.services.embedding_service import EmbeddingService
from src.application.use_cases.search_call_history import (
    DEFAULT_MIN_SIMILARITY,
    SearchCallHistoryQuery,
    SearchCallHistoryUseCase,
)
from src.domain.entities.call import Call
from src.domain.value_objects.embedding import Embedding
from src.domain.value_objects.phone import E164Number
from src.tests.fakes import FakeCallRepository, FakeEmbeddingProvider, embedding_at

CALLER = E164Number("+380509998877")
OTHER_CALLER = E164Number("+380631112233")


def past_call(
    agent_id: uuid.UUID,
    caller: E164Number,
    summary: str,
    embedding: Embedding | None,
) -> Call:
    return Call(
        agent_id=agent_id,
        vapi_call_id=str(uuid.uuid4()),
        caller_number=caller,
        summary=summary,
        embedding=embedding,
    )


async def search(calls: list[Call], agent_id: uuid.UUID) -> list[str]:
    use_case = SearchCallHistoryUseCase(
        FakeCallRepository(calls), EmbeddingService(FakeEmbeddingProvider())
    )
    matches = await use_case.execute(
        SearchCallHistoryQuery(
            agent_id=agent_id, caller_number=CALLER, query="my refund"
        )
    )
    return [m.call.summary or "" for m in matches]


async def test_finds_this_callers_earlier_calls():
    agent_id = uuid.uuid4()
    calls = [past_call(agent_id, CALLER, "Asked about refund", embedding_at(0.9))]

    assert await search(calls, agent_id) == ["Asked about refund"]


async def test_ignores_other_callers_and_other_agents():
    agent_id, other_agent = uuid.uuid4(), uuid.uuid4()
    calls = [
        past_call(agent_id, OTHER_CALLER, "Someone else", embedding_at(0.99)),
        past_call(other_agent, CALLER, "Other agent", embedding_at(0.99)),
    ]

    assert await search(calls, agent_id) == []


async def test_respects_the_similarity_floor():
    agent_id = uuid.uuid4()
    calls = [
        past_call(agent_id, CALLER, "Close", embedding_at(DEFAULT_MIN_SIMILARITY + 0.01)),
        past_call(agent_id, CALLER, "Far", embedding_at(DEFAULT_MIN_SIMILARITY - 0.01)),
    ]

    assert await search(calls, agent_id) == ["Close"]


async def test_calls_stored_without_an_embedding_are_never_matched():
    agent_id = uuid.uuid4()
    calls = [past_call(agent_id, CALLER, "Not recallable", None)]

    assert await search(calls, agent_id) == []
