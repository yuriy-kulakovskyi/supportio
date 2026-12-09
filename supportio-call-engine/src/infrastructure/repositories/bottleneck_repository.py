import uuid
from abc import ABC, abstractmethod

from src.domain.entities.bottleneck import Bottleneck, BottleneckMatch
from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.embedding import Embedding


class BottleneckRepository(ABC):
    @abstractmethod
    async def save_many(self, bottlenecks: list[Bottleneck]) -> list[Bottleneck]:
        """Insert or update a batch of resolved cases."""

    @abstractmethod
    async def replace_for_call(
        self, call_id: uuid.UUID, bottlenecks: list[Bottleneck]
    ) -> list[Bottleneck]:
        """Swap what one call taught us, atomically.

        Clearing and re-inserting must stand or fall together: a half-applied
        replace destroys previously learned rows while the caller is told the
        report was recorded.
        """

    @abstractmethod
    async def replace_business_cases(
        self, business_id: BusinessSlug, cases: list[Bottleneck]
    ) -> list[Bottleneck]:
        """Swap the cases the business entered itself, atomically.

        Only rows with `source='business'` of that business are replaced; the
        cases its agents learned on calls are left alone.
        """

    @abstractmethod
    async def search(
        self,
        *,
        business_id: BusinessSlug | None,
        agent_id: uuid.UUID,
        query_embedding: Embedding,
        limit: int = 3,
    ) -> list[BottleneckMatch]:
        """Nearest neighbours by cosine distance, closest first.

        Scoped to the business, falling back to the agent alone when there is
        none: a fix learned from one caller is meant to help the next one, but
        never a caller of some other business.
        """

    @abstractmethod
    async def list_for_agent(
        self,
        agent_id: uuid.UUID,
        limit: int = 50,
        offset: int = 0,
    ) -> list[Bottleneck]:
        """Most recently learned first."""

    @abstractmethod
    async def list_for_business(
        self,
        *,
        business_id: BusinessSlug | None,
        agent_id: uuid.UUID,
        limit: int = 50,
        offset: int = 0,
    ) -> list[Bottleneck]:
        """Most recently learned first, over the same rows a live call sees."""

    @abstractmethod
    async def list_for_call(self, call_id: uuid.UUID) -> list[Bottleneck]:
        """What one call taught, in the order it was learned."""

    @abstractmethod
    async def delete(self, bottleneck_id: uuid.UUID, business_id: BusinessSlug) -> bool:
        """Remove one case of that business. False when there was none: never
        learned, already removed, or another business's."""

    @abstractmethod
    async def delete_for_call(self, call_id: uuid.UUID) -> None:
        """Drop what was learned from one call, so re-extraction is idempotent."""
