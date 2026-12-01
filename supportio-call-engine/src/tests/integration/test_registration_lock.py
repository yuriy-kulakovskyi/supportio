"""Two registrations of the same assistant, racing on two real connections.

Without the lock both would see "no agent yet" and the loser would fail on
the unique constraint. With it, the second waits for the first to commit and
then updates the agent the first created.

These sessions really commit, unlike the rest of the integration tests, so
the rows they write are removed again at the end.
"""

import asyncio

from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.pool import NullPool

from src.application.services.agent_service import AgentService
from src.application.services.phone_number_service import PhoneNumberService
from src.application.use_cases.register_agent import (
    RegisterAgentCommand,
    RegisterAgentUseCase,
)
from src.domain.value_objects.phone import E164Number
from src.infrastructure.db.models.agent import AgentModel
from src.infrastructure.db.models.phone_number import PhoneNumberModel
from src.infrastructure.db.repositories import (
    SqlAlchemyAgentRepository,
    SqlAlchemyPhoneNumberRepository,
)
from src.infrastructure.locks import PostgresAdvisoryLocks
from src.tests.fakes.clock import FixedClock

ASSISTANT_ID = "asst-race"
NUMBER = E164Number("+380679990011")


def use_case_for(session: AsyncSession) -> RegisterAgentUseCase:
    clock = FixedClock()
    return RegisterAgentUseCase(
        AgentService(
            SqlAlchemyAgentRepository(session), clock, PostgresAdvisoryLocks(session)
        ),
        PhoneNumberService(SqlAlchemyPhoneNumberRepository(session), clock),
    )


def command(name: str) -> RegisterAgentCommand:
    return RegisterAgentCommand(
        name=name, assistant_id=ASSISTANT_ID, number=NUMBER, provider="vapi"
    )


async def test_concurrent_registrations_wait_instead_of_duplicating(database_url):
    engine = create_async_engine(database_url, poolclass=NullPool)
    try:
        async with (
            AsyncSession(engine, expire_on_commit=False) as first,
            AsyncSession(engine, expire_on_commit=False) as second,
        ):
            first_agent, _ = await use_case_for(first).execute(command("First"))

            # The first transaction still holds the lock, so this must wait.
            racer = asyncio.create_task(use_case_for(second).execute(command("Second")))
            await asyncio.sleep(0.3)
            assert not racer.done()

            await first.commit()
            second_agent, number = await asyncio.wait_for(racer, timeout=5)
            await second.commit()

        assert second_agent.id == first_agent.id
        assert second_agent.name == "Second"
        assert number.agent_id == first_agent.id
        async with AsyncSession(engine) as check:
            agents = await SqlAlchemyAgentRepository(check).list_all()
            assert [a.id for a in agents if a.vapi_assistant_id == ASSISTANT_ID] == [
                first_agent.id
            ]
    finally:
        async with AsyncSession(engine) as cleanup:
            await cleanup.execute(
                delete(PhoneNumberModel).where(PhoneNumberModel.number == str(NUMBER))
            )
            await cleanup.execute(
                delete(AgentModel).where(AgentModel.vapi_assistant_id == ASSISTANT_ID)
            )
            await cleanup.commit()
        await engine.dispose()
