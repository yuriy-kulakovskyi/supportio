"""Phone numbers: looking them up and pointing them at an agent."""

import uuid
from dataclasses import dataclass

from src.application.ports.clock import Clock
from src.domain.entities.phone_number import PhoneNumber
from src.domain.value_objects.phone import E164Number
from src.infrastructure.repositories.phone_number_repository import (
    PhoneNumberRepository,
)


@dataclass(frozen=True, slots=True)
class NumberRoute:
    """A number the business service lists for an agent."""

    number: E164Number
    provider: str
    provider_sid: str | None
    label: str | None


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

    async def route_only(
        self, agent_id: uuid.UUID, routes: list[NumberRoute]
    ) -> list[PhoneNumber]:
        """Route exactly `routes` to `agent_id`: each listed number now
        reaches it (taken from another agent if need be), and the agent's
        numbers that are no longer listed are released."""
        listed = {route.number for route in routes}
        for current in await self._phone_numbers.list_for_agent(agent_id):
            if current.number not in listed:
                current.release()
                await self.save(current)

        routed = []
        for route in routes:
            existing = await self.find_by_number(route.number)
            if existing is None:
                phone_number = PhoneNumber(
                    number=route.number,
                    provider=route.provider,
                    provider_sid=route.provider_sid,
                    label=route.label,
                    agent_id=agent_id,
                    created_at=self._clock.now(),
                )
            else:
                phone_number = existing.routed_by_business(
                    provider=route.provider,
                    provider_sid=route.provider_sid,
                    label=route.label,
                    agent_id=agent_id,
                )
            routed.append(await self.save(phone_number))
        return routed

    async def release_all(self, agent_id: uuid.UUID) -> None:
        for phone_number in await self._phone_numbers.list_for_agent(agent_id):
            phone_number.release()
            await self.save(phone_number)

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
