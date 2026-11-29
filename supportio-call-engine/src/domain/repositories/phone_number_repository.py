import uuid
from abc import ABC, abstractmethod

from src.domain.entities.phone_number import PhoneNumber
from src.domain.value_objects.phone import E164Number


class PhoneNumberRepository(ABC):
    @abstractmethod
    async def save(self, phone_number: PhoneNumber) -> PhoneNumber:
        """Insert or update, returning the persisted entity."""

    @abstractmethod
    async def get_by_phone_number_id(
        self, phone_number_id: uuid.UUID
    ) -> PhoneNumber | None: ...

    @abstractmethod
    async def get_by_number(self, number: E164Number) -> PhoneNumber | None: ...

    @abstractmethod
    async def list_for_agent(self, agent_id: uuid.UUID) -> list[PhoneNumber]: ...

    @abstractmethod
    async def delete(self, phone_number_id: uuid.UUID) -> None: ...
