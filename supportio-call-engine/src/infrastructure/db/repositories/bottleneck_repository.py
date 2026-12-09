import uuid

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from src.domain.entities.bottleneck import (
    SOURCE_BUSINESS,
    Bottleneck,
    BottleneckMatch,
)
from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.embedding import Embedding
from src.infrastructure.db import mappers
from src.infrastructure.db.models.bottleneck import BottleneckModel
from src.infrastructure.db.scope import business_scope
from src.infrastructure.repositories.bottleneck_repository import BottleneckRepository


class SqlAlchemyBottleneckRepository(BottleneckRepository):
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def save_many(self, bottlenecks: list[Bottleneck]) -> list[Bottleneck]:
        if not bottlenecks:
            return []

        # A SAVEPOINT, because these rows are written on the end-of-call path
        # AFTER the call itself has been flushed but before the request's
        # commit. A database error here would otherwise abort the whole
        # transaction and take the call row down with it -- catching the
        # Python exception does not undo an aborted Postgres transaction.
        async with self._session.begin_nested():
            return await self._write(bottlenecks)

    async def replace_for_call(
        self, call_id: uuid.UUID, bottlenecks: list[Bottleneck]
    ) -> list[Bottleneck]:
        if call_id is None:
            # `WHERE call_id = NULL` is never true, so a None would quietly
            # match nothing instead of clearing the rows it was meant to.
            raise ValueError("call_id is required")

        # ONE savepoint around the clear AND the re-insert. Separately, the
        # DELETE would survive a failing insert: Vapi re-delivers reports, so
        # a replay whose insert failed would destroy what the first delivery
        # learned while the webhook still answered 200.
        async with self._session.begin_nested():
            await self._session.execute(
                delete(BottleneckModel).where(BottleneckModel.call_id == call_id)
            )
            return await self._write(bottlenecks)

    async def replace_business_cases(
        self, business_id: BusinessSlug, cases: list[Bottleneck]
    ) -> list[Bottleneck]:
        if not business_id:
            # Same reason as `call_id` above: an empty business would quietly
            # clear nothing instead of the rows it was meant to.
            raise ValueError("business_id is required")
        if any(
            case.source != SOURCE_BUSINESS or case.business_id != business_id
            for case in cases
        ):
            raise ValueError("every case must be this business's own")

        # One savepoint, for the same reason as `replace_for_call`. Only the
        # business's own rows are cleared: what its agents learned on calls
        # is never touched by a new list from the business.
        async with self._session.begin_nested():
            await self._session.execute(
                delete(BottleneckModel).where(
                    BottleneckModel.business_id == str(business_id),
                    BottleneckModel.source == SOURCE_BUSINESS,
                )
            )
            return await self._write(cases)

    async def search(
        self,
        *,
        business_id: BusinessSlug | None,
        agent_id: uuid.UUID,
        query_embedding: Embedding,
        limit: int = 3,
    ) -> list[BottleneckMatch]:
        distance = BottleneckModel.embedding.cosine_distance(query_embedding.as_list())

        result = await self._session.execute(
            select(BottleneckModel, distance.label("distance"))
            .where(self._scope(business_id, agent_id))
            .order_by(distance)
            .limit(limit)
        )
        return [
            BottleneckMatch(
                bottleneck=mappers.bottleneck_to_entity(row.BottleneckModel),
                distance=float(row.distance),
            )
            for row in result
        ]

    async def list_for_agent(
        self,
        agent_id: uuid.UUID,
        limit: int = 50,
        offset: int = 0,
    ) -> list[Bottleneck]:
        result = await self._session.scalars(
            select(BottleneckModel)
            .where(BottleneckModel.agent_id == agent_id)
            .order_by(
                BottleneckModel.occurred_at.desc().nullslast(),
                BottleneckModel.created_at.desc(),
            )
            .limit(limit)
            .offset(offset)
        )
        return [mappers.bottleneck_to_entity(model) for model in result]

    async def list_for_business(
        self,
        *,
        business_id: BusinessSlug | None,
        agent_id: uuid.UUID,
        limit: int = 50,
        offset: int = 0,
    ) -> list[Bottleneck]:
        result = await self._session.scalars(
            select(BottleneckModel)
            .where(self._scope(business_id, agent_id))
            .order_by(
                BottleneckModel.occurred_at.desc().nullslast(),
                BottleneckModel.created_at.desc(),
            )
            .limit(limit)
            .offset(offset)
        )
        return [mappers.bottleneck_to_entity(model) for model in result]

    async def list_for_call(self, call_id: uuid.UUID) -> list[Bottleneck]:
        result = await self._session.scalars(
            select(BottleneckModel)
            .where(BottleneckModel.call_id == call_id)
            .order_by(BottleneckModel.created_at, BottleneckModel.id)
        )
        return [mappers.bottleneck_to_entity(model) for model in result]

    async def delete(self, bottleneck_id: uuid.UUID, business_id: BusinessSlug) -> bool:
        result = await self._session.execute(
            delete(BottleneckModel)
            .where(
                BottleneckModel.id == bottleneck_id,
                BottleneckModel.business_id == str(business_id),
            )
            .returning(BottleneckModel.id)
        )
        return result.first() is not None

    async def delete_for_call(self, call_id: uuid.UUID) -> None:
        if call_id is None:
            # `WHERE call_id = NULL` is never true, so a None would quietly
            # match nothing instead of clearing the rows it was meant to.
            raise ValueError("call_id is required")

        await self._session.execute(
            delete(BottleneckModel).where(BottleneckModel.call_id == call_id)
        )

    # --- internals ---------------------------------------------------------

    @staticmethod
    def _scope(business_id: BusinessSlug | None, agent_id: uuid.UUID):
        return business_scope(
            BottleneckModel.business_id,
            BottleneckModel.agent_id,
            business_id,
            agent_id,
        )

    async def _write(self, bottlenecks: list[Bottleneck]) -> list[Bottleneck]:
        """Merge a batch and read it back. Callers own the SAVEPOINT."""
        if not bottlenecks:
            return []

        models = [
            await self._session.merge(mappers.bottleneck_to_model(bottleneck))
            for bottleneck in bottlenecks
        ]
        await self._session.flush()
        for model in models:
            await self._session.refresh(model)
        return [mappers.bottleneck_to_entity(model) for model in models]
