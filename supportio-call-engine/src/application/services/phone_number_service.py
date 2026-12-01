"""Phone numbers: looking them up and pointing them at an agent."""

import uuid

from src.application.ports.clock import Clock
from src.domain.entities.phone_number import PhoneNumber
from src.domain.value_objects.phone import E164Number
from src.infrastructure.repositories.phone_number_repository import (
    PhoneNumberRepository,
)


class PhoneNumberService:
    def __init__(
        self, phone_number_repository: PhoneNumberRepository, clock: Clock
    ) -> None:
        self._phone_numbers = phone_number_repository
        self._clock = clock

    async def find_by_number(self, number: E164Number) -> PhoneNumber | None:
        return await self._phone_numbers.get_by_number(number)

    async def save(self, phone_number: PhoneNumber) -> PhoneNumber:
        return await self._phone_numbers.save(phone_number)

    async def assign(
        self, number: E164Number, *, provider: str, agent_id: uuid.UUID
    ) -> PhoneNumber:
        """Route `number` to `agent_id`, creating the number if it is new."""
        existing = await self.find_by_number(number)
        if existing is None:
            phone_number = PhoneNumber(
                number=number,
                provider=provider,
                agent_id=agent_id,
                created_at=self._clock.now(),
            )
        else:
            phone_number = existing.reassigned(provider=provider, agent_id=agent_id)
        return await self.save(phone_number)
