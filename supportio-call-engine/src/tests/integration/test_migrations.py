"""Migrations run against a database of their own, from the pre-Phase-1 schema.

Synchronous on purpose: Alembic's env.py starts its own event loop.
"""

import asyncio
import uuid
from collections.abc import Iterator

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

from src.config import settings
from src.tests.integration.conftest import ALEMBIC_INI

# The schema before knowledge was shared across a business.
BEFORE_SHARED_KNOWLEDGE = "a7c3e9d41b20"


async def _execute(url: str, sql: str, params: dict | None = None, autocommit=False):
    engine = create_async_engine(
        url,
        poolclass=NullPool,
        isolation_level="AUTOCOMMIT" if autocommit else "READ COMMITTED",
    )
    try:
        async with engine.begin() as connection:
            result = await connection.execute(text(sql), params or {})
            return result.all() if result.returns_rows else None
    finally:
        await engine.dispose()


@pytest.fixture
def scratch_database(database_url: str) -> Iterator[str]:
    name = f"migrations_{uuid.uuid4().hex[:8]}"
    asyncio.run(_execute(database_url, f"CREATE DATABASE {name}", autocommit=True))
    url = make_url(database_url).set(database=name).render_as_string(False)
    original = settings.database_url
    settings.database_url = url
    try:
        yield url
    finally:
        settings.database_url = original
        asyncio.run(
            _execute(
                database_url, f"DROP DATABASE {name} WITH (FORCE)", autocommit=True
            )
        )


def alembic() -> Config:
    return Config(str(ALEMBIC_INI))


def test_existing_knowledge_stays_searchable_by_its_business(scratch_database):
    command.upgrade(alembic(), BEFORE_SHARED_KNOWLEDGE)
    agent_id, loner_id = uuid.uuid4(), uuid.uuid4()
    asyncio.run(
        _execute(
            scratch_database,
            "INSERT INTO agents (id, name, business_id, system_prompt, llm_model,"
            " temperature, language, max_call_duration, is_active, created_at,"
            " updated_at) VALUES"
            " (:a, 'A', 'acme', '', 'm', 0.7, 'en', 600, true, now(), now()),"
            " (:b, 'B', NULL, '', 'm', 0.7, 'en', 600, true, now(), now())",
            {"a": agent_id, "b": loner_id},
        )
    )
    asyncio.run(
        _execute(
            scratch_database,
            "INSERT INTO knowledge (id, agent_id, content, embedding,"
            " embedding_model, chunk_index, extra, created_at, updated_at)"
            " SELECT gen_random_uuid(), agent_id, content, '[1,0,0]', 'm', 0,"
            " '{}', now(), now() FROM (VALUES (CAST(:a AS uuid), 'acme chunk'),"
            " (CAST(:b AS uuid), 'loner chunk')) AS v(agent_id, content)",
            {"a": agent_id, "b": loner_id},
        )
    )

    command.upgrade(alembic(), "head")

    rows = asyncio.run(
        _execute(
            scratch_database,
            "SELECT content, business_id, agent_id FROM knowledge ORDER BY content",
        )
    )
    assert rows is not None
    assert [tuple(r) for r in rows] == [
        ("acme chunk", "acme", agent_id),
        ("loner chunk", None, loner_id),
    ]


def test_head_downgrades_to_the_pre_phase_one_schema_and_back(scratch_database):
    command.upgrade(alembic(), "head")

    command.downgrade(alembic(), BEFORE_SHARED_KNOWLEDGE)
    command.upgrade(alembic(), "head")

    version = asyncio.run(
        _execute(scratch_database, "SELECT version_num FROM alembic_version")
    )
    assert version is not None and len(version) == 1


# The schema before the outbox.
BEFORE_OUTBOX = "c86a3f52b761"


def test_the_outbox_migration_upgrades_and_downgrades(scratch_database):
    tables = (
        "SELECT count(*) FROM information_schema.tables WHERE table_name = 'outbox'"
    )
    indexes = "SELECT indexname FROM pg_indexes WHERE tablename = 'outbox'"

    command.upgrade(alembic(), "head")
    assert asyncio.run(_execute(scratch_database, tables)) == [(1,)]
    names = {row[0] for row in asyncio.run(_execute(scratch_database, indexes)) or []}
    assert {
        "pk_outbox",
        "ix_outbox_pending_available_at",
        "ix_outbox_status",
        "ix_outbox_pending_type_dedupe_key",
    } <= names

    command.downgrade(alembic(), BEFORE_OUTBOX)
    assert asyncio.run(_execute(scratch_database, tables)) == [(0,)]

    command.upgrade(alembic(), "head")
    assert asyncio.run(_execute(scratch_database, tables)) == [(1,)]
