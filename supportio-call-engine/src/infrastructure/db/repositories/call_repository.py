import uuid

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from src.domain.entities.call import Call, CallMatch
from src.domain.repositories.call_repository import CallRepository
from src.domain.value_objects.embedding import Embedding
from src.domain.value_objects.phone import E164Number
from src.infrastructure.db import mappers
from src.infrastructure.db.models.call import CallModel


class SqlAlchemyCallRepository(CallRepository):
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def save(self, call: Call) -> Call:
        model = await self._session.merge(mappers.call_to_model(call))
        await self._session.flush()
        await self._session.refresh(model)
        return mappers.call_to_entity(model)

    async def get_by_vapi_call_id(self, vapi_call_id: str) -> Call | None:
        model = await self._session.scalar(
            select(CallModel).where(CallModel.vapi_call_id == vapi_call_id)
        )
        return mappers.call_to_entity(model) if model else None

    async def search_for_caller(
        self,
        agent_id: uuid.UUID,
        caller_number: E164Number,
        query_embedding: Embedding,
        limit: int = 3,
    ) -> list[CallMatch]:
        distance = CallModel.embedding.cosine_distance(query_embedding.as_list())

        result = await self._session.execute(
            select(CallModel, distance.label("distance"))
            .where(
                CallModel.agent_id == agent_id,
                CallModel.caller_number == str(caller_number),
                CallModel.embedding.is_not(None),
            )
            .order_by(distance)
            .limit(limit)
        )
        return [
            CallMatch(
                call=mappers.call_to_entity(row.CallModel),
                distance=float(row.distance),
            )
            for row in result
        ]

    async def list_recent_for_caller(
        self,
        agent_id: uuid.UUID,
        caller_number: E164Number,
        limit: int = 3,
    ) -> list[Call]:
        result = await self._session.scalars(
            select(CallModel)
            .where(
                CallModel.agent_id == agent_id,
                CallModel.caller_number == str(caller_number),
            )
            .order_by(CallModel.ended_at.desc().nullslast())
            .limit(limit)
        )
        return [mappers.call_to_entity(model) for model in result]

    async def delete_by_agent_id(self, agent_id: uuid.UUID) -> int:
        result = await self._session.execute(
            delete(CallModel).where(CallModel.agent_id == agent_id)
        )
        return result.rowcount
