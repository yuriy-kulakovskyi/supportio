import uuid
from abc import ABC, abstractmethod

from src.domain.entities.agent import Agent


class AgentRepository(ABC):
    @abstractmethod
    async def save(self, agent: Agent) -> Agent:
        """Insert or update, returning the persisted entity."""

    @abstractmethod
    async def get(self, agent_id: uuid.UUID) -> Agent | None: ...

    @abstractmethod
    async def get_by_vapi_assistant_id(self, assistant_id: str) -> Agent | None: ...

    @abstractmethod
    async def get_by_external_id(self, external_id: str) -> Agent | None:
        """The agent the business service knows by `external_id`."""

    @abstractmethod
    async def list_active(self) -> list[Agent]: ...

    @abstractmethod
    async def list_all(self) -> list[Agent]: ...

    @abstractmethod
    async def delete(self, agent_id: uuid.UUID) -> None: ...
