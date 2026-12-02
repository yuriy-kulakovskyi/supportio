import uuid

import pytest

from src.application.services.knowledge_service import (
    DEFAULT_MIN_SIMILARITY,
    DEFAULT_RELATIVE_MARGIN,
)
from src.domain.entities.knowledge import Knowledge
from src.domain.value_objects.business import BusinessSlug
from src.tests.fakes import (
    FakeEmbeddingProvider,
    FakeKnowledgeRepository,
    at_similarity,
    embedding_at,
)
from src.tests.fakes.clock import NOW
from src.tests.fakes.services import knowledge_service

ACME = BusinessSlug("acme")
GLOBEX = BusinessSlug("globex")


def chunk(
    agent_id: uuid.UUID | None,
    content: str,
    similarity: float,
    business_id: BusinessSlug | None = None,
) -> Knowledge:
    return Knowledge(
        created_at=NOW,
        agent_id=agent_id,
        business_id=business_id,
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

    matches = await knowledge_service(repository, provider).search(
        agent_id=agent_id, business_id=None, query="refund"
    )

    assert [m.knowledge.content for m in matches] == ["best", "close"]
    assert provider.query_texts == ["refund"]


async def test_search_floor_and_margin_can_be_overridden():
    agent_id = uuid.uuid4()
    repository = FakeKnowledgeRepository(
        [chunk(agent_id, "strong", 0.95), chunk(agent_id, "weak", 0.3)]
    )

    matches = await knowledge_service(repository).search(
        agent_id=agent_id,
        business_id=None,
        query="refund",
        min_similarity=0.0,
        relative_margin=1.0,
    )

    assert [m.knowledge.content for m in matches] == ["strong", "weak"]


async def test_search_respects_the_limit():
    agent_id = uuid.uuid4()
    repository = FakeKnowledgeRepository(
        [chunk(agent_id, f"c{i}", 0.95 - i * 0.001) for i in range(5)]
    )

    matches = await knowledge_service(repository).search(
        agent_id=agent_id, business_id=None, query="q", limit=2
    )

    assert [m.knowledge.content for m in matches] == ["c0", "c1"]


async def test_top_similarity_is_unfiltered():
    agent_id = uuid.uuid4()
    repository = FakeKnowledgeRepository([chunk(agent_id, "x", 1.0)])
    provider = FakeEmbeddingProvider({"hello": at_similarity(0.1)})

    score = await knowledge_service(repository, provider).top_similarity(
        agent_id=agent_id, business_id=None, query="hello"
    )

    assert score == pytest.approx(0.1)


async def test_search_sees_the_business_and_the_agents_own_rows_only():
    me, teammate, stranger = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    repository = FakeKnowledgeRepository(
        [
            chunk(teammate, "loaded by a teammate", 0.9, ACME),
            chunk(None, "business-wide", 0.9, ACME),
            chunk(me, "my own", 0.9),
            chunk(teammate, "a teammate's own", 0.9),
            chunk(stranger, "another business's", 0.9, GLOBEX),
        ]
    )

    matches = await knowledge_service(repository).search(
        agent_id=me, business_id=ACME, query="q", relative_margin=1.0
    )

    assert sorted(m.knowledge.content for m in matches) == [
        "business-wide",
        "loaded by a teammate",
        "my own",
    ]


async def test_without_a_business_search_sees_only_the_agents_own_rows():
    me, other = uuid.uuid4(), uuid.uuid4()
    repository = FakeKnowledgeRepository(
        [
            chunk(me, "mine", 0.9),
            chunk(me, "loaded for a business", 0.9, ACME),
            chunk(other, "theirs", 0.9),
        ]
    )

    matches = await knowledge_service(repository).search(
        agent_id=me, business_id=None, query="q", relative_margin=1.0
    )

    assert sorted(m.knowledge.content for m in matches) == [
        "loaded for a business",
        "mine",
    ]


def test_knowledge_must_belong_to_someone():
    with pytest.raises(ValueError, match="business or an agent"):
        chunk(None, "orphan", 0.9)
