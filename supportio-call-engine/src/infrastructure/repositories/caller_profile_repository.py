import uuid
from abc import ABC, abstractmethod

from src.domain.entities.caller_profile import CallerProfile
from src.domain.value_objects.phone import E164Number


class CallerProfileRepository(ABC):
    @abstractmethod
    async def get(
        self, agent_id: uuid.UUID, caller_number: E164Number
    ) -> CallerProfile | None: ...

    @abstractmethod
    async def save(self, profile: CallerProfile) -> CallerProfile:
        """Insert or update, returning the persisted entity.

        Written on the end-of-call path after the call itself: a failure here
        must never cost the call row.
        """
