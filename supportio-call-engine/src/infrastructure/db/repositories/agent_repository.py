import uuid

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from src.domain.entities.agent import Agent
from src.infrastructure.db import mappers
from src.infrastructure.db.models.agent import AgentModel
from src.infrastructure.repositories.agent_repository import AgentRepository


class SqlAlchemyAgentRepository(AgentRepository):
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def save(self, agent: Agent) -> Agent:
        model = await self._session.merge(mappers.agent_to_model(agent))
        await self._session.flush()
        await self._session.refresh(model)
        return mappers.agent_to_entity(model)

    async def get(self, agent_id: uuid.UUID) -> Agent | None:
        model = await self._session.get(AgentModel, agent_id)
        return mappers.agent_to_entity(model) if model else None

    async def get_by_vapi_assistant_id(self, assistant_id: str) -> Agent | None:
        model = await self._session.scalar(
            select(AgentModel).where(AgentModel.vapi_assistant_id == assistant_id)
        )
        return mappers.agent_to_entity(model) if model else None

    async def get_by_external_id(self, external_id: str) -> Agent | None:
        model = await self._session.scalar(
            select(AgentModel).where(AgentModel.external_id == external_id)
        )
        return mappers.agent_to_entity(model) if model else None

    async def list_active(self) -> list[Agent]:
        result = await self._session.scalars(
            select(AgentModel)
            .where(AgentModel.is_active.is_(True))
            .order_by(AgentModel.created_at.desc())
        )
        return [mappers.agent_to_entity(model) for model in result]

    async def list_all(self) -> list[Agent]:
        result = await self._session.scalars(
            select(AgentModel).order_by(AgentModel.created_at.desc())
        )
        return [mappers.agent_to_entity(model) for model in result]

    async def delete(self, agent_id: uuid.UUID) -> None:
        await self._session.execute(delete(AgentModel).where(AgentModel.id == agent_id))
