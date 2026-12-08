"""Applying the portal's knowledge snapshots, over fakes."""

from datetime import datetime, timedelta

import pytest

from src.application.services.chunking_service import ChunkingService
from src.application.services.knowledge_snapshot_service import (
    KnowledgeSnapshotService,
)
from src.application.use_cases.replace_business_knowledge import (
    ReplaceBusinessKnowledgeCommand,
    ReplaceBusinessKnowledgeUseCase,
    SnapshotDocument,
)
from src.domain.entities.knowledge import Knowledge
from src.domain.errors.knowledge import (
    KnowledgeSnapshotTooLargeError,
    UnreadableDocumentError,
)
from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.embedding import Embedding
from src.tests.fakes import (
    FakeEmbeddingProvider,
    FakeKnowledgeRepository,
    FakeKnowledgeSnapshotRepository,
)
from src.tests.fakes.clock import NOW, FixedClock
from src.tests.fakes.document_store import FakeDocumentStore
from src.tests.fakes.locks import FakeLocks
from src.tests.fakes.log_context import RecordingLogContext
from src.tests.fakes.services import knowledge_service

ACME = BusinessSlug("acme")
GLOBEX = BusinessSlug("globex")
T1 = NOW
T2 = NOW + timedelta(minutes=1)


class World:
    def __init__(
        self,
        documents: dict[str, str | bytes] | None = None,
        *,
        max_bytes: int = 20 * 1024 * 1024,
        max_chunks: int = 40_000,
        existing: list[Knowledge] | None = None,
    ) -> None:
        self.clock = FixedClock()
        self.knowledge = FakeKnowledgeRepository(existing)
        self.snapshots = FakeKnowledgeSnapshotRepository()
        self.store = FakeDocumentStore(documents)
        self.provider = FakeEmbeddingProvider()
        self.locks = FakeLocks()
        self.log = RecordingLogContext()
        self.use_case = ReplaceBusinessKnowledgeUseCase(
            knowledge_service(self.knowledge, self.provider, self.clock),
            KnowledgeSnapshotService(
                self.snapshots, self.store, self.locks, self.clock
            ),
            # Small chunks, so a paragraph each.
            ChunkingService(max_chars=20),
            self.log,
            max_bytes=max_bytes,
            max_chunks=max_chunks,
        )

    def contents(self, business: BusinessSlug = ACME) -> list[str]:
        return sorted(
            c.content
            for c in self.knowledge.chunks.values()
            if c.business_id == business
        )


def snapshot(at, *docs: tuple[str, str, str | None]) -> ReplaceBusinessKnowledgeCommand:
    return ReplaceBusinessKnowledgeCommand(
        business_id=ACME,
        updated_at=at,
        documents=[SnapshotDocument(key, title, source) for key, title, source in docs],
    )


async def applied_at(world: World) -> datetime:
    applied = await world.snapshots.get(ACME)
    assert applied is not None
    return applied.updated_at


FAQ = ("acme/1/faq.md", "FAQ", "faq.md")
PRICES = ("acme/1/prices.md", "Prices", None)


async def test_replaces_the_business_knowledge_with_its_documents():
    world = World(
        {
            "acme/1/faq.md": "We open at nine.\n\nClosed on Sunday.",
            "acme/1/prices.md": "A cut is 300 UAH.",
        },
        existing=[
            Knowledge(
                content="old",
                embedding=Embedding.of([1.0], "m"),
                business_id=ACME,
                created_at=NOW,
            ),
            Knowledge(
                content="theirs",
                embedding=Embedding.of([1.0], "m"),
                business_id=GLOBEX,
                created_at=NOW,
            ),
        ],
    )

    outcome = await world.use_case.execute(snapshot(T1, FAQ, PRICES))

    assert outcome == "applied"
    assert world.contents() == [
        "A cut is 300 UAH.",
        "Closed on Sunday.",
        "We open at nine.",
    ]
    assert world.contents(GLOBEX) == ["theirs"]
    faq = sorted(
        (c for c in world.knowledge.chunks.values() if c.title == "FAQ"),
        key=lambda c: c.chunk_index,
    )
    assert [(c.chunk_index, c.source, c.agent_id) for c in faq] == [
        (0, "faq.md", None),
        (1, "faq.md", None),
    ]
    assert all(c.created_at == NOW for c in faq)
    assert await applied_at(world) == T1
    assert world.log.business_ids == [ACME]


async def test_an_empty_snapshot_clears_the_business_knowledge():
    world = World({"acme/1/faq.md": "We open at nine."})
    await world.use_case.execute(snapshot(T1, FAQ))

    await world.use_case.execute(snapshot(T2))

    assert world.contents() == []


async def test_an_older_or_repeated_snapshot_is_dropped_before_any_work():
    world = World({"acme/1/faq.md": "We open at nine."})
    await world.use_case.execute(snapshot(T2, FAQ))
    world.store.reads.clear()
    world.provider.document_texts.clear()

    for at in (T1, T2):
        assert await world.use_case.execute(snapshot(at)) == "stale"

    assert world.store.reads == []
    assert world.provider.document_texts == []
    assert world.contents() == ["We open at nine."]


async def test_a_snapshot_overtaken_while_embedding_is_dropped():
    world = World({"acme/1/faq.md": "We open at nine."})
    # A newer snapshot lands while this one embeds.
    embed = world.provider.embed_documents

    async def embed_and_be_overtaken(texts: list[str]) -> list[Embedding]:
        await world.use_case.execute(snapshot(T2))
        return await embed(texts)

    world.provider.embed_documents = embed_and_be_overtaken  # type: ignore[method-assign]

    assert await world.use_case.execute(snapshot(T1, FAQ)) == "stale"
    assert world.contents() == []
    assert await applied_at(world) == T2


async def test_holds_the_business_lock_around_the_write():
    world = World({"acme/1/faq.md": "x"})

    await world.use_case.execute(snapshot(T1, FAQ))

    assert world.locks.held == [("knowledge-snapshot:acme",)]


async def test_an_edit_embeds_only_the_text_that_changed():
    world = World(
        {"acme/1/faq.md": "We open at nine.", "acme/1/prices.md": "A cut is 300 UAH."}
    )
    await world.use_case.execute(snapshot(T1, FAQ, PRICES))
    world.provider.document_texts.clear()
    world.store.documents["acme/1/prices.md"] = "A cut is 350 UAH."

    await world.use_case.execute(snapshot(T2, FAQ, PRICES))

    assert world.provider.document_texts == ["A cut is 350 UAH."]
    assert world.contents() == ["A cut is 350 UAH.", "We open at nine."]


async def test_never_reuses_another_business_or_model_embedding():
    world = World(
        {"acme/1/faq.md": "We open at nine."},
        existing=[
            Knowledge(
                content="We open at nine.",
                embedding=Embedding.of([1.0], "other-model"),
                business_id=ACME,
                created_at=NOW,
            ),
            Knowledge(
                content="We open at nine.",
                embedding=Embedding.of([1.0], world_model()),
                business_id=GLOBEX,
                created_at=NOW,
            ),
        ],
    )

    await world.use_case.execute(snapshot(T1, FAQ))

    assert world.provider.document_texts == ["We open at nine."]


def world_model() -> str:
    return FakeEmbeddingProvider().model


@pytest.mark.parametrize(
    ("limits", "documents"),
    [
        ({"max_bytes": 10}, {"acme/1/faq.md": "Ми відкриті."}),
        ({"max_chunks": 1}, {"acme/1/faq.md": "We open at nine.\n\nClosed on Sunday."}),
    ],
)
async def test_a_snapshot_over_a_cap_is_refused_and_changes_nothing(limits, documents):
    world = World(documents, **limits)

    with pytest.raises(KnowledgeSnapshotTooLargeError):
        await world.use_case.execute(snapshot(T1, FAQ))

    assert world.provider.document_texts == []
    assert world.contents() == []
    assert await world.snapshots.get(ACME) is None


async def test_stops_reading_once_the_size_cap_is_passed():
    world = World({"acme/1/faq.md": "x" * 11, "acme/1/prices.md": "y"}, max_bytes=10)

    with pytest.raises(KnowledgeSnapshotTooLargeError):
        await world.use_case.execute(snapshot(T1, FAQ, PRICES))

    assert world.store.reads == ["acme/1/faq.md"]


async def test_a_document_that_is_not_text_changes_nothing():
    world = World({"acme/1/faq.md": b"\xff\xfe"})

    with pytest.raises(UnreadableDocumentError):
        await world.use_case.execute(snapshot(T1, FAQ))

    assert await world.snapshots.get(ACME) is None
