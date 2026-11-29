"""Use case: turn raw text chunks into Knowledge entities and store them."""

import uuid
from dataclasses import dataclass, field
from typing import Any

from src.application.services.embedding_service import EmbeddingService
from src.domain.entities.knowledge import Knowledge
from src.domain.repositories.knowledge_repository import KnowledgeRepository


@dataclass(frozen=True, slots=True)
class IngestKnowledgeCommand:
    agent_id: uuid.UUID
    chunks: list[str]
    title: str | None = None
    source: str | None = None
    metadata: dict[str, Any] = field(default_factory=dict)


class IngestKnowledgeUseCase:
    def __init__(
        self,
        knowledge_repository: KnowledgeRepository,
        embedding_service: EmbeddingService,
    ) -> None:
        self._repository = knowledge_repository
        self._embeddings = embedding_service

    async def execute(self, command: IngestKnowledgeCommand) -> list[Knowledge]:
        if not command.chunks:
            return []

        embeddings = await self._embeddings.embed_documents(command.chunks)

        entities = [
            Knowledge(
                agent_id=command.agent_id,
                content=content,
                embedding=embedding,
                title=command.title,
                source=command.source,
                chunk_index=index,
                metadata=dict(command.metadata),
            )
            for index, (content, embedding) in enumerate(
                zip(command.chunks, embeddings, strict=True)
            )
        ]
        return await self._repository.save_many(entities)
