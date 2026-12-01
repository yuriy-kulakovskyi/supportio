import uuid

import pytest

from src.application.services.knowledge_service import (
    DEFAULT_MIN_SIMILARITY,
    DEFAULT_RELATIVE_MARGIN,
)
from src.domain.entities.knowledge import Knowledge
from src.tests.fakes import (
    FakeEmbeddingProvider,
    FakeKnowledgeRepository,
    at_similarity,
    embedding_at,
)
from src.tests.fakes.clock import NOW
from src.tests.fakes.services import knowledge_service


def chunk(agent_id: uuid.UUID, content: str, similarity: float) -> Knowledge:
    return Knowledge(
        created_at=NOW,
        agent_id=agent_id,
        content=content,
        embedding=embedding_at(similarity),
    )


def test_thresholds_are_unchanged():
    assert (DEFAULT_MIN_SIMILARITY, DEFAULT_RELATIVE_MARGIN) == (0.795, 0.05)


async def test_search_embeds_the_query_and_applies_floor_and_margin():
    agent_id = uuid.uuid4()
    provider = FakeEmbeddingProvider()
    repository = FakeKnowledgeRepository(
        [
            chunk(agent_id, "best", 0.95),
            chunk(agent_id, "close", 0.92),
            chunk(agent_id, "too far from the best", 0.89),
            chunk(agent_id, "below the floor", DEFAULT_MIN_SIMILARITY - 0.01),
        ]
    )

    matches = await knowledge_service(repository, provider).search(agent_id, "refund")

    assert [m.knowledge.content for m in matches] == ["best", "close"]
    assert provider.query_texts == ["refund"]


async def test_search_floor_and_margin_can_be_overridden():
    agent_id = uuid.uuid4()
    repository = FakeKnowledgeRepository(
        [chunk(agent_id, "strong", 0.95), chunk(agent_id, "weak", 0.3)]
    )

    matches = await knowledge_service(repository).search(
        agent_id, "refund", min_similarity=0.0, relative_margin=1.0
    )

    assert [m.knowledge.content for m in matches] == ["strong", "weak"]


async def test_search_respects_the_limit():
    agent_id = uuid.uuid4()
    repository = FakeKnowledgeRepository(
        [chunk(agent_id, f"c{i}", 0.95 - i * 0.001) for i in range(5)]
    )

    matches = await knowledge_service(repository).search(agent_id, "q", limit=2)

    assert [m.knowledge.content for m in matches] == ["c0", "c1"]


async def test_top_similarity_is_unfiltered():
    agent_id = uuid.uuid4()
    repository = FakeKnowledgeRepository([chunk(agent_id, "x", 1.0)])
    provider = FakeEmbeddingProvider({"hello": at_similarity(0.1)})

    score = await knowledge_service(repository, provider).top_similarity(
        agent_id, "hello"
    )

    assert score == pytest.approx(0.1)


async def test_delete_for_agent_leaves_other_agents_alone():
    agent_id, other_id = uuid.uuid4(), uuid.uuid4()
    repository = FakeKnowledgeRepository(
        [chunk(agent_id, "mine", 0.9), chunk(other_id, "theirs", 0.9)]
    )

    await knowledge_service(repository).delete_for_agent(agent_id)

    assert [c.content for c in repository.chunks.values()] == ["theirs"]
