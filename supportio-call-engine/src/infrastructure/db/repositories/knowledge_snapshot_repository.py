from sqlalchemy.ext.asyncio import AsyncSession

from src.domain.entities.knowledge_snapshot import KnowledgeSnapshot
from src.domain.value_objects.business import BusinessSlug
from src.infrastructure.db import mappers
from src.infrastructure.db.models.knowledge_snapshot import KnowledgeSnapshotModel
from src.infrastructure.repositories.knowledge_snapshot_repository import (
    KnowledgeSnapshotRepository,
)


class SqlAlchemyKnowledgeSnapshotRepository(KnowledgeSnapshotRepository):
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get(self, business_id: BusinessSlug) -> KnowledgeSnapshot | None:
        model = await self._session.get(KnowledgeSnapshotModel, str(business_id))
        return mappers.knowledge_snapshot_to_entity(model) if model else None

    async def save(self, snapshot: KnowledgeSnapshot) -> KnowledgeSnapshot:
        model = await self._session.merge(mappers.knowledge_snapshot_to_model(snapshot))
        await self._session.flush()
        return mappers.knowledge_snapshot_to_entity(model)
