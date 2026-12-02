import uuid

from src.application.use_cases.search_knowledge import (
    DEFAULT_MIN_SIMILARITY,
    SearchKnowledgeQuery,
    SearchKnowledgeUseCase,
)
from src.domain.entities.knowledge import Knowledge
from src.tests.fakes import FakeKnowledgeRepository, embedding_at
from src.tests.fakes.clock import NOW
from src.tests.fakes.services import knowledge_service


def chunk(agent_id: uuid.UUID, content: str, similarity: float) -> Knowledge:
    return Knowledge(
        created_at=NOW,
        agent_id=agent_id,
        content=content,
        embedding=embedding_at(similarity),
    )


async def search(chunks: list[Knowledge], agent_id: uuid.UUID) -> list[str]:
    use_case = SearchKnowledgeUseCase(
        knowledge_service(FakeKnowledgeRepository(chunks))
    )
    matches = await use_case.execute(
        SearchKnowledgeQuery(
            agent_id=agent_id, business_id=None, query="how long does a refund take"
        )
    )
    return [m.knowledge.content for m in matches]


async def test_returns_relevant_chunks_best_first():
    agent_id = uuid.uuid4()
    chunks = [
        chunk(agent_id, "second", 0.85),
        chunk(agent_id, "first", 0.87),
    ]

    assert await search(chunks, agent_id) == ["first", "second"]


async def test_nothing_above_the_floor_returns_nothing():
    agent_id = uuid.uuid4()
    chunks = [chunk(agent_id, "off topic", DEFAULT_MIN_SIMILARITY - 0.01)]

    assert await search(chunks, agent_id) == []


async def test_drops_chunks_much_weaker_than_the_best_one():
    agent_id = uuid.uuid4()
    chunks = [
        chunk(agent_id, "strong", 0.95),
        chunk(agent_id, "weak but above floor", 0.85),
    ]

    assert await search(chunks, agent_id) == ["strong"]


async def test_never_returns_another_agents_knowledge():
    agent_id, other_id = uuid.uuid4(), uuid.uuid4()
    chunks = [chunk(other_id, "someone else's", 0.99)]

    assert await search(chunks, agent_id) == []
