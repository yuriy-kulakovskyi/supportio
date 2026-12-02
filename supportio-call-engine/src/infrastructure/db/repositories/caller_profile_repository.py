import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from src.domain.entities.caller_profile import CallerProfile
from src.domain.value_objects.phone import E164Number
from src.infrastructure.db import mappers
from src.infrastructure.db.models.caller_profile import CallerProfileModel
from src.infrastructure.repositories.caller_profile_repository import (
    CallerProfileRepository,
)


class SqlAlchemyCallerProfileRepository(CallerProfileRepository):
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get(
        self, agent_id: uuid.UUID, caller_number: E164Number
    ) -> CallerProfile | None:
        model = await self._session.scalar(
            select(CallerProfileModel).where(
                CallerProfileModel.agent_id == agent_id,
                CallerProfileModel.caller_number == str(caller_number),
            )
        )
        return mappers.caller_profile_to_entity(model) if model else None

    async def save(self, profile: CallerProfile) -> CallerProfile:
        # A SAVEPOINT, as for resolved cases: this runs after the call row is
        # flushed, and a database error here must not abort the transaction
        # that is about to commit it.
        async with self._session.begin_nested():
            model = await self._session.merge(mappers.caller_profile_to_model(profile))
            await self._session.flush()
        await self._session.refresh(model)
        return mappers.caller_profile_to_entity(model)
