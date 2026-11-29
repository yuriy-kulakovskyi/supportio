import uuid
from abc import ABC, abstractmethod

from src.domain.entities.call import Call, CallMatch
from src.domain.value_objects.embedding import Embedding
from src.domain.value_objects.phone import E164Number


class CallRepository(ABC):
    @abstractmethod
    async def save(self, call: Call) -> Call:
        """Insert or update, returning the persisted entity."""

    @abstractmethod
    async def get_by_vapi_call_id(self, vapi_call_id: str) -> Call | None: ...

    @abstractmethod
    async def search_for_caller(
        self,
        agent_id: uuid.UUID,
        caller_number: E164Number,
        query_embedding: Embedding,
        limit: int = 3,
    ) -> list[CallMatch]:
        """Past calls from this caller, most similar first."""

    @abstractmethod
    async def list_recent_for_caller(
        self,
        agent_id: uuid.UUID,
        caller_number: E164Number,
        limit: int = 3,
    ) -> list[Call]: ...

    @abstractmethod
    async def delete_by_agent_id(self, agent_id: uuid.UUID) -> int:
        """Delete all calls for an agent. Returns the number of deleted calls."""
