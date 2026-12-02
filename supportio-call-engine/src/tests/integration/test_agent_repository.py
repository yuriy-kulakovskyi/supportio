import pytest
from sqlalchemy.exc import IntegrityError

from src.domain.entities.agent import Agent
from src.domain.value_objects.webhook_secret import hash_secret
from src.infrastructure.db.repositories import SqlAlchemyAgentRepository
from src.tests.fakes.clock import NOW


async def test_sync_fields_and_secret_hashes_round_trip(session):
    repository = SqlAlchemyAgentRepository(session)
    agent = Agent(
        created_at=NOW, name="Bot", external_id="node-1", source_updated_at=NOW
    )
    agent.rotate_webhook_secret("old", NOW)
    agent.rotate_webhook_secret("new", NOW)

    saved = await repository.save(agent)
    loaded = await repository.get(saved.id)

    assert loaded is not None
    assert (loaded.external_id, loaded.source_updated_at) == ("node-1", NOW)
    assert loaded.webhook_secret_hash == hash_secret("new")
    assert loaded.previous_webhook_secret_hash == hash_secret("old")
    assert loaded.accepts_webhook_secret("old", NOW)


async def test_get_by_external_id(session):
    repository = SqlAlchemyAgentRepository(session)
    wanted = await repository.save(Agent(created_at=NOW, name="A", external_id="n-1"))
    await repository.save(Agent(created_at=NOW, name="B", external_id="n-2"))

    assert await repository.get_by_external_id("n-1") == wanted
    assert await repository.get_by_external_id("missing") is None


async def test_external_id_is_unique(session):
    repository = SqlAlchemyAgentRepository(session)
    await repository.save(Agent(created_at=NOW, name="A", external_id="n-1"))

    with pytest.raises(IntegrityError):
        async with session.begin_nested():
            await repository.save(Agent(created_at=NOW, name="B", external_id="n-1"))
