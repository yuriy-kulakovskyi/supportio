import pytest
from sqlalchemy.exc import IntegrityError

from src.domain.entities.caller_profile import CallerProfile
from src.domain.value_objects.phone import E164Number
from src.infrastructure.db.repositories import SqlAlchemyCallerProfileRepository
from src.tests.fakes.clock import NOW
from src.tests.integration.helpers import saved_agent

CALLER = E164Number("+380509998877")


async def test_profile_round_trips_and_resaving_updates_in_place(session):
    agent = await saved_agent(session)
    repository = SqlAlchemyCallerProfileRepository(session)
    profile = await repository.save(
        CallerProfile(agent_id=agent.id, caller_number=CALLER, created_at=NOW)
    )

    profile.learn_name("Yuri")
    await repository.save(profile)
    loaded = await repository.get(agent.id, CALLER)

    assert loaded is not None
    assert (loaded.id, loaded.name, loaded.created_at) == (profile.id, "Yuri", NOW)


async def test_profiles_are_per_agent(session):
    agent = await saved_agent(session)
    other = await saved_agent(session)
    repository = SqlAlchemyCallerProfileRepository(session)
    await repository.save(
        CallerProfile(
            agent_id=agent.id, caller_number=CALLER, name="Yuri", created_at=NOW
        )
    )

    assert await repository.get(other.id, CALLER) is None


async def test_a_failed_save_leaves_the_transaction_usable(session):
    agent = await saved_agent(session)
    repository = SqlAlchemyCallerProfileRepository(session)
    await repository.save(
        CallerProfile(agent_id=agent.id, caller_number=CALLER, created_at=NOW)
    )

    # A second profile for the same caller breaks the unique constraint.
    with pytest.raises(IntegrityError):
        await repository.save(
            CallerProfile(agent_id=agent.id, caller_number=CALLER, created_at=NOW)
        )

    # The savepoint rolled back alone: the call row's transaction lives on.
    assert await repository.get(agent.id, CALLER) is not None
