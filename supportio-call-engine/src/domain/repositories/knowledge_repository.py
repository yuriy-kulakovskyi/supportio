import uuid
from abc import ABC, abstractmethod

from src.domain.entities.knowledge import Knowledge, KnowledgeMatch
from src.domain.value_objects.embedding import Embedding


class KnowledgeRepository(ABC):
    @abstractmethod
    async def save(self, chunk: Knowledge) -> Knowledge:
        """Insert or update one chunk."""

    @abstractmethod
    async def save_many(self, chunks: list[Knowledge]) -> list[Knowledge]:
        """Insert or update a batch of chunks."""

    @abstractmethod
    async def get(self, knowledge_id: uuid.UUID) -> Knowledge | None: ...

    @abstractmethod
    async def search(
        self,
        agent_id: uuid.UUID,
        query_embedding: Embedding,
        limit: int = 5,
    ) -> list[KnowledgeMatch]:
        """Nearest neighbours by cosine distance, closest first."""

    @abstractmethod
    async def delete_for_agent(self, agent_id: uuid.UUID) -> None: ...
