import uuid
from abc import ABC, abstractmethod

from src.domain.entities.knowledge import Knowledge, KnowledgeMatch
from src.domain.value_objects.business import BusinessSlug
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
        *,
        business_id: BusinessSlug | None,
        agent_id: uuid.UUID,
        query_embedding: Embedding,
        limit: int = 5,
    ) -> list[KnowledgeMatch]:
        """Nearest neighbours by cosine distance, closest first.

        Scoped like resolved cases: the business's chunks plus the agent's
        own business-less ones, or the agent's own alone without a business.
        """

    @abstractmethod
    async def embeddings_by_hash(
        self, business_id: BusinessSlug, content_hashes: set[str], model: str
    ) -> dict[str, Embedding]:
        """The stored embedding of each given chunk text the business already
        has, made by `model`; a hash it doesn't have is left out. Never another
        business's: what one business wrote is never derived from another's."""

    @abstractmethod
    async def replace_for_business(
        self, business_id: BusinessSlug, chunks: list[Knowledge]
    ) -> list[Knowledge]:
        """Swap the business's whole knowledge base, atomically.

        A failed insert must leave the old chunks in place: an empty
        knowledge base would have every call answer "I cannot confirm".
        """

    @abstractmethod
    async def replace_for_agent(
        self, agent_id: uuid.UUID, chunks: list[Knowledge]
    ) -> list[Knowledge]:
        """Swap the agent's own business-less chunks, atomically.

        Its business's chunks are not the agent's to replace.
        """
