"""Rows the integration tests need as foreign-key parents."""

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from src.domain.entities.agent import Agent
from src.domain.entities.call import Call
from src.domain.value_objects.business import BusinessSlug
from src.infrastructure.db.repositories import (
    SqlAlchemyAgentRepository,
    SqlAlchemyCallRepository,
)


async def saved_agent(
    session: AsyncSession, business_id: BusinessSlug | None = None, name: str = "Bot"
) -> Agent:
    return await SqlAlchemyAgentRepository(session).save(
        Agent(name=name, business_id=business_id)
    )


async def saved_call(session: AsyncSession, agent_id: uuid.UUID) -> Call:
    return await SqlAlchemyCallRepository(session).save(
        Call(agent_id=agent_id, vapi_call_id=str(uuid.uuid4()))
    )
