"""Knowledge snapshots from the portal, against a real Postgres."""

from datetime import timedelta

import pytest
from sqlalchemy import text

from src.application.services.chunking_service import ChunkingService
from src.application.services.knowledge_snapshot_service import (
    KnowledgeSnapshotService,
)
from src.application.use_cases.replace_business_knowledge import (
    ReplaceBusinessKnowledgeCommand,
    ReplaceBusinessKnowledgeUseCase,
    SnapshotDocument,
)
from src.domain.entities.bottleneck import Bottleneck
from src.domain.entities.knowledge import Knowledge
from src.domain.entities.knowledge_snapshot import KnowledgeSnapshot
from src.domain.value_objects.business import BusinessSlug
from src.infrastructure.db.repositories import (
    SqlAlchemyBottleneckRepository,
    SqlAlchemyKnowledgeRepository,
    SqlAlchemyKnowledgeSnapshotRepository,
)
from src.infrastructure.locks import PostgresAdvisoryLocks
from src.tests.fakes import FAKE_MODEL, FakeEmbeddingProvider, embedding_at
from src.tests.fakes.clock import NOW, FixedClock
from src.tests.fakes.document_store import FakeDocumentStore
from src.tests.fakes.log_context import RecordingLogContext
from src.tests.fakes.services import knowledge_service
from src.tests.integration.helpers import saved_agent

ACME = BusinessSlug("acme")
GLOBEX = BusinessSlug("globex")


def chunk(content: str, business: BusinessSlug, model: str = FAKE_MODEL) -> Knowledge:
    embedding = embedding_at(0.9)
    return Knowledge(
        content=content,
        embedding=type(embedding).of(embedding.as_list(), model),
        business_id=business,
        created_at=NOW,
    )


async def test_records_the_last_applied_snapshot_per_business(session):
    repository = SqlAlchemyKnowledgeSnapshotRepository(session)
    assert await repository.get(ACME) is None

    await repository.save(KnowledgeSnapshot(ACME, NOW, created_at=NOW))
    later = await repository.get(ACME)
    assert later is not None
    later.advance(NOW + timedelta(minutes=1))
    await repository.save(later)

    stored = await repository.get(ACME)
    assert stored is not None
    assert stored.updated_at == NOW + timedelta(minutes=1)
    assert stored.created_at == NOW
    assert await repository.get(GLOBEX) is None


async def test_finds_stored_embeddings_by_text_for_the_business_and_model(session):
    repository = SqlAlchemyKnowledgeRepository(session)
    await repository.save_many(
        [
            chunk("We open at nine.", ACME),
            chunk("Theirs.", GLOBEX),
            chunk("Old model.", ACME, model="older-model"),
        ]
    )
    hashes = {
        Knowledge.hash_content(t) for t in ("We open at nine.", "Theirs.", "Old model.")
    }

    found = await repository.embeddings_by_hash(ACME, hashes, FAKE_MODEL)

    assert set(found) == {Knowledge.hash_content("We open at nine.")}
    assert found[Knowledge.hash_content("We open at nine.")].model == FAKE_MODEL


async def test_the_database_hashes_text_as_the_code_does(session):
    # The migration backfilled existing rows in SQL; new ones are hashed in
    # Python. Both must agree, or nothing old would ever be reused.
    content = "Ми відкриті з 9 до 18. Ціна: 300 ₴."
    result = await session.execute(
        text("SELECT encode(sha256(convert_to(:content, 'UTF8')), 'hex')"),
        {"content": content},
    )

    assert result.scalar_one() == Knowledge.hash_content(content)


def use_case(session, documents: dict[str, str | bytes]):
    clock = FixedClock()
    return ReplaceBusinessKnowledgeUseCase(
        knowledge_service(
            SqlAlchemyKnowledgeRepository(session), FakeEmbeddingProvider(), clock
        ),
        KnowledgeSnapshotService(
            SqlAlchemyKnowledgeSnapshotRepository(session),
            FakeDocumentStore(documents),
            PostgresAdvisoryLocks(session),
            clock,
        ),
        ChunkingService(600),
        RecordingLogContext(),
        max_bytes=20 * 1024 * 1024,
        max_chunks=40_000,
    )


def snapshot(at, *keys: str) -> ReplaceBusinessKnowledgeCommand:
    return ReplaceBusinessKnowledgeCommand(
        business_id=ACME,
        updated_at=at,
        documents=[SnapshotDocument(key, key, None) for key in keys],
    )


async def business_contents(session, business: BusinessSlug) -> list[str]:
    result = await session.execute(
        text("SELECT content FROM knowledge WHERE business_id = :b ORDER BY content"),
        {"b": str(business)},
    )
    return list(result.scalars())


async def test_a_snapshot_replaces_the_knowledge_and_leaves_call_learned_cases(
    session,
):
    agent = await saved_agent(session, ACME)
    cases = SqlAlchemyBottleneckRepository(session)
    await cases.save_many(
        [
            Bottleneck(
                created_at=NOW,
                agent_id=agent.id,
                business_id=ACME,
                problem="Router blinks red.",
                resolution="Unplug it.",
                embedding=embedding_at(0.9),
            )
        ]
    )
    await SqlAlchemyKnowledgeRepository(session).save(chunk("Old FAQ.", ACME))

    outcome = await use_case(
        session, {"a.md": "We open at nine.", "b.md": "Cash only."}
    ).execute(snapshot(NOW, "a.md", "b.md"))

    assert outcome == "applied"
    assert await business_contents(session, ACME) == ["Cash only.", "We open at nine."]
    learned = await cases.list_for_business(business_id=ACME, agent_id=agent.id)
    assert [b.problem for b in learned] == ["Router blinks red."]
    applied = await SqlAlchemyKnowledgeSnapshotRepository(session).get(ACME)
    assert applied is not None
    assert applied.updated_at == NOW


async def test_a_failure_partway_keeps_the_previous_knowledge(session):
    await use_case(session, {"a.md": "We open at nine."}).execute(snapshot(NOW, "a.md"))

    # The second document can't be read: nothing of the new snapshot lands.
    with pytest.raises(KeyError):
        await use_case(session, {"a.md": "We open at ten."}).execute(
            snapshot(NOW + timedelta(minutes=1), "a.md", "missing.md")
        )

    assert await business_contents(session, ACME) == ["We open at nine."]
    applied = await SqlAlchemyKnowledgeSnapshotRepository(session).get(ACME)
    assert applied is not None
    assert applied.updated_at == NOW
