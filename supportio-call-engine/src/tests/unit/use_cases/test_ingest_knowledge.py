import uuid

from src.application.services.embedding_service import EmbeddingService
from src.application.use_cases.ingest_knowledge import (
    IngestKnowledgeCommand,
    IngestKnowledgeUseCase,
)
from src.tests.fakes import FakeEmbeddingProvider, FakeKnowledgeRepository


def make_use_case() -> tuple[
    IngestKnowledgeUseCase, FakeKnowledgeRepository, FakeEmbeddingProvider
]:
    repository = FakeKnowledgeRepository()
    provider = FakeEmbeddingProvider()
    return (
        IngestKnowledgeUseCase(repository, EmbeddingService(provider)),
        repository,
        provider,
    )


async def test_stores_each_chunk_with_its_position_and_source():
    use_case, repository, _ = make_use_case()
    agent_id = uuid.uuid4()

    saved = await use_case.execute(
        IngestKnowledgeCommand(
            agent_id=agent_id,
            chunks=["Refunds take five days.", "We open at nine."],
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
            agent_id=uuid.uuid4(), chunks=["a", "b"], metadata={"lang": "en"}
        )
    )
    saved[0].metadata["lang"] = "uk"

    assert saved[1].metadata == {"lang": "en"}


async def test_no_chunks_means_no_embedding_and_nothing_saved():
    use_case, repository, provider = make_use_case()

    saved = await use_case.execute(
        IngestKnowledgeCommand(agent_id=uuid.uuid4(), chunks=[])
    )

    assert saved == []
    assert repository.chunks == {}
    assert provider.document_texts == []
