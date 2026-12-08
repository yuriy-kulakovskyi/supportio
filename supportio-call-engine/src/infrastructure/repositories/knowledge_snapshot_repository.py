from abc import ABC, abstractmethod

from src.domain.entities.knowledge_snapshot import KnowledgeSnapshot
from src.domain.value_objects.business import BusinessSlug


class KnowledgeSnapshotRepository(ABC):
    @abstractmethod
    async def get(self, business_id: BusinessSlug) -> KnowledgeSnapshot | None: ...

    @abstractmethod
    async def save(self, snapshot: KnowledgeSnapshot) -> KnowledgeSnapshot:
        """Insert or update the business's row."""
