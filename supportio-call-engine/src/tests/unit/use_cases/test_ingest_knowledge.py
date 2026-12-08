import uuid

from src.application.services.chunking_service import ChunkingService
from src.application.use_cases.ingest_knowledge import (
    IngestKnowledgeCommand,
    IngestKnowledgeUseCase,
)
from src.domain.entities.knowledge import Knowledge
from src.domain.value_objects.business import BusinessSlug
from src.tests.fakes import FakeEmbeddingProvider, FakeKnowledgeRepository, embedding_at
from src.tests.fakes.clock import NOW, FixedClock
from src.tests.fakes.services import knowledge_service

# Two paragraphs too long to pack into one 30-character chunk.
TWO_PARAGRAPHS = "Refunds take five days.\n\nWe open at nine."


def make_use_case(
    clock: FixedClock | None = None,
    existing: list[Knowledge] | None = None,
) -> tuple[IngestKnowledgeUseCase, FakeKnowledgeRepository, FakeEmbeddingProvider]:
    repository = FakeKnowledgeRepository(existing)
    provider = FakeEmbeddingProvider()
    return (
        IngestKnowledgeUseCase(
            knowledge_service(repository, provider, clock),
            # Small, so the two paragraphs below stay two chunks.
            ChunkingService(max_chars=30),
        ),
        repository,
        provider,
    )


async def test_stores_each_chunk_with_its_position_and_source():
    use_case, repository, _ = make_use_case()
    agent_id = uuid.uuid4()

    saved = await use_case.execute(
        IngestKnowledgeCommand(
            agent_id=agent_id,
            business_id=None,
            text=TWO_PARAGRAPHS,
            title="FAQ",
            source="faq.md",
            metadata={"lang": "en"},
        )
    )

    assert [(c.content, c.chunk_index) for c in saved] == [
        ("Refunds take five days.", 0),
        ("We open at nine.", 1),
    ]
    assert all(c.agent_id == agent_id for c in saved)
    assert all((c.title, c.source) == ("FAQ", "faq.md") for c in saved)
    assert all(c.metadata == {"lang": "en"} for c in saved)
    assert len(repository.chunks) == 2


async def test_each_chunk_gets_its_own_copy_of_the_metadata():
    use_case, _, _ = make_use_case()

    saved = await use_case.execute(
        IngestKnowledgeCommand(
            agent_id=uuid.uuid4(),
            business_id=None,
            text=TWO_PARAGRAPHS,
            metadata={"lang": "en"},
        )
    )
    saved[0].metadata["lang"] = "uk"

    assert saved[1].metadata == {"lang": "en"}


async def test_blank_text_means_no_embedding_and_nothing_saved():
    use_case, repository, provider = make_use_case()

    saved = await use_case.execute(
        IngestKnowledgeCommand(agent_id=uuid.uuid4(), business_id=None, text="  \n\n ")
    )

    assert saved == []
    assert repository.chunks == {}
    assert provider.document_texts == []


async def test_every_chunk_of_a_batch_is_stamped_with_the_same_moment():
    use_case, _, _ = make_use_case(clock=FixedClock(NOW))

    saved = await use_case.execute(
        IngestKnowledgeCommand(
            agent_id=uuid.uuid4(), business_id=None, text=TWO_PARAGRAPHS
        )
    )

    assert [c.created_at for c in saved] == [NOW, NOW]


ACME = BusinessSlug("acme")


def old_chunk(
    agent_id: uuid.UUID | None, content: str, business_id: BusinessSlug | None = None
) -> Knowledge:
    return Knowledge(
        created_at=NOW,
        agent_id=agent_id,
        business_id=business_id,
        content=content,
        embedding=embedding_at(0.9),
    )


async def test_by_default_new_chunks_are_added_to_the_existing_ones():
    agent_id = uuid.uuid4()
    use_case, repository, _ = make_use_case(existing=[old_chunk(agent_id, "old")])

    await use_case.execute(
        IngestKnowledgeCommand(agent_id=agent_id, business_id=None, text="new")
    )

    assert sorted(c.content for c in repository.chunks.values()) == ["new", "old"]


async def test_replace_clears_only_this_agents_own_chunks_first():
    agent_id, other_id = uuid.uuid4(), uuid.uuid4()
    use_case, repository, _ = make_use_case(
        existing=[
            old_chunk(agent_id, "old"),
            old_chunk(other_id, "someone else's"),
            old_chunk(agent_id, "its business's", ACME),
        ]
    )

    await use_case.execute(
        IngestKnowledgeCommand(
            agent_id=agent_id, business_id=None, text="new", replace=True
        )
    )

    assert sorted(c.content for c in repository.chunks.values()) == [
        "its business's",
        "new",
        "someone else's",
    ]


async def test_with_a_business_the_chunks_belong_to_it():
    agent_id = uuid.uuid4()
    use_case, _, _ = make_use_case()

    saved = await use_case.execute(
        IngestKnowledgeCommand(agent_id=agent_id, business_id=ACME, text="a")
    )

    assert [(c.business_id, c.agent_id) for c in saved] == [(ACME, agent_id)]


async def test_replace_with_a_business_swaps_the_whole_business_knowledge():
    agent_id, teammate = uuid.uuid4(), uuid.uuid4()
    use_case, repository, _ = make_use_case(
        existing=[
            old_chunk(teammate, "a teammate's copy", ACME),
            old_chunk(None, "business-wide", ACME),
            old_chunk(agent_id, "my own, business-less"),
            old_chunk(uuid.uuid4(), "globex's", BusinessSlug("globex")),
        ]
    )

    await use_case.execute(
        IngestKnowledgeCommand(
            agent_id=agent_id, business_id=ACME, text="new", replace=True
        )
    )

    assert sorted(c.content for c in repository.chunks.values()) == [
        "globex's",
        "my own, business-less",
        "new",
    ]
