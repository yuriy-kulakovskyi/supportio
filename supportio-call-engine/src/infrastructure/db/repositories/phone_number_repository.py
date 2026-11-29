import uuid

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from src.domain.entities.phone_number import PhoneNumber
from src.domain.repositories.phone_number_repository import PhoneNumberRepository
from src.domain.value_objects.phone import E164Number
from src.infrastructure.db import mappers
from src.infrastructure.db.models.phone_number import PhoneNumberModel


class SqlAlchemyPhoneNumberRepository(PhoneNumberRepository):
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def save(self, phone_number: PhoneNumber) -> PhoneNumber:
        model = await self._session.merge(
            mappers.phone_number_to_model(phone_number)
        )
        await self._session.flush()
        await self._session.refresh(model)
        return mappers.phone_number_to_entity(model)

    async def get_by_phone_number_id(
        self, phone_number_id: uuid.UUID
    ) -> PhoneNumber | None:
        model = await self._session.get(PhoneNumberModel, phone_number_id)
        return mappers.phone_number_to_entity(model) if model else None

    async def get_by_number(self, number: E164Number) -> PhoneNumber | None:
        model = await self._session.scalar(
            select(PhoneNumberModel).where(PhoneNumberModel.number == str(number))
        )
        return mappers.phone_number_to_entity(model) if model else None

    async def list_for_agent(self, agent_id: uuid.UUID) -> list[PhoneNumber]:
        result = await self._session.scalars(
            select(PhoneNumberModel)
            .where(PhoneNumberModel.agent_id == agent_id)
            .order_by(PhoneNumberModel.number)
        )
        return [mappers.phone_number_to_entity(model) for model in result]

    async def delete(self, phone_number_id: uuid.UUID) -> None:
        await self._session.execute(
            delete(PhoneNumberModel).where(PhoneNumberModel.id == phone_number_id)
        )
