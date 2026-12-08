import uuid
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from src.domain.entities.knowledge import Knowledge, KnowledgeMatch
from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.embedding import Embedding
from src.infrastructure.db import mappers
from src.infrastructure.db.models.knowledge import KnowledgeModel
from src.infrastructure.db.scope import business_scope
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
        return await self._write(chunks)

    async def get(self, knowledge_id: uuid.UUID) -> Knowledge | None:
        model = await self._session.get(KnowledgeModel, knowledge_id)
        return mappers.knowledge_to_entity(model) if model else None

    async def search(
        self,
        *,
        business_id: BusinessSlug | None,
        agent_id: uuid.UUID,
        query_embedding: Embedding,
        limit: int = 5,
    ) -> list[KnowledgeMatch]:
        distance = KnowledgeModel.embedding.cosine_distance(query_embedding.as_list())

        result = await self._session.execute(
            select(KnowledgeModel, distance.label("distance"))
            .where(
                business_scope(
                    KnowledgeModel.business_id,
                    KnowledgeModel.agent_id,
                    business_id,
                    agent_id,
                )
            )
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

    async def replace_for_business(
        self, business_id: BusinessSlug, chunks: list[Knowledge]
    ) -> list[Knowledge]:
        if not business_id:
            # An empty business would quietly clear nothing instead of the
            # rows it was meant to.
            raise ValueError("business_id is required")
        if any(chunk.business_id != business_id for chunk in chunks):
            raise ValueError("every chunk must belong to this business")
        return await self._replace(
            KnowledgeModel.business_id == str(business_id), chunks
        )

    async def replace_for_agent(
        self, agent_id: uuid.UUID, chunks: list[Knowledge]
    ) -> list[Knowledge]:
        if agent_id is None:
            # `WHERE agent_id = NULL` is never true: see `replace_for_business`.
            raise ValueError("agent_id is required")
        if any(c.agent_id != agent_id or c.business_id for c in chunks):
            raise ValueError("every chunk must be this agent's own, business-less")
        return await self._replace(
            (KnowledgeModel.agent_id == agent_id)
            & KnowledgeModel.business_id.is_(None),
            chunks,
        )

    async def embeddings_by_hash(
        self, business_id: BusinessSlug, content_hashes: set[str], model: str
    ) -> dict[str, Embedding]:
        if not content_hashes:
            return {}
        result = await self._session.execute(
            select(KnowledgeModel.content_hash, KnowledgeModel.embedding).where(
                KnowledgeModel.business_id == str(business_id),
                KnowledgeModel.embedding_model == model,
                KnowledgeModel.content_hash.in_(content_hashes),
            )
        )
        # The same text twice in one knowledge base has the same embedding,
        # so keeping either is right.
        return {
            row.content_hash: Embedding.of(list(row.embedding), model) for row in result
        }

    # --- internals ---------------------------------------------------------

    async def _replace(self, owned: Any, chunks: list[Knowledge]) -> list[Knowledge]:
        # ONE savepoint around the clear AND the insert: apart, a failing
        # insert would leave the owner with no knowledge at all.
        async with self._session.begin_nested():
            await self._session.execute(delete(KnowledgeModel).where(owned))
            return await self._write(chunks)

    async def _write(self, chunks: list[Knowledge]) -> list[Knowledge]:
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
