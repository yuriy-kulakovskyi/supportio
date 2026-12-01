import uuid

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from src.domain.entities.knowledge import Knowledge, KnowledgeMatch
from src.domain.value_objects.embedding import Embedding
from src.infrastructure.db import mappers
from src.infrastructure.db.models.knowledge import KnowledgeModel
from src.infrastructure.repositories.knowledge_repository import KnowledgeRepository


class SqlAlchemyKnowledgeRepository(KnowledgeRepository):
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def save(self, chunk: Knowledge) -> Knowledge:
        model = await self._session.merge(mappers.knowledge_to_model(chunk))
        await self._session.flush()
        await self._session.refresh(model)
        return mappers.knowledge_to_entity(model)

    async def save_many(self, chunks: list[Knowledge]) -> list[Knowledge]:
        if not chunks:
            return []

        models = [
            await self._session.merge(mappers.knowledge_to_model(chunk))
            for chunk in chunks
        ]
        await self._session.flush()
        for model in models:
            await self._session.refresh(model)
        return [mappers.knowledge_to_entity(model) for model in models]

    async def get(self, knowledge_id: uuid.UUID) -> Knowledge | None:
        model = await self._session.get(KnowledgeModel, knowledge_id)
        return mappers.knowledge_to_entity(model) if model else None

    async def search(
        self,
        agent_id: uuid.UUID,
        query_embedding: Embedding,
        limit: int = 5,
    ) -> list[KnowledgeMatch]:
        distance = KnowledgeModel.embedding.cosine_distance(query_embedding.as_list())

        result = await self._session.execute(
            select(KnowledgeModel, distance.label("distance"))
            .where(KnowledgeModel.agent_id == agent_id)
            .order_by(distance)
            .limit(limit)
        )
        return [
            KnowledgeMatch(
                knowledge=mappers.knowledge_to_entity(row.KnowledgeModel),
                distance=float(row.distance),
            )
            for row in result
        ]

    async def delete_for_agent(self, agent_id: uuid.UUID) -> None:
        await self._session.execute(
            delete(KnowledgeModel).where(KnowledgeModel.agent_id == agent_id)
        )
