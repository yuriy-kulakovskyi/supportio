"""A real Postgres with pgvector, migrated once per run, rolled back per test.

The container is thrown away at the end of the run, so nothing here can
touch the development database. Each test gets a session inside an outer
transaction that is rolled back afterwards; the repositories' own
savepoints nest inside it.
"""

from collections.abc import AsyncIterator, Iterator
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.pool import NullPool

from src.config import settings

PGVECTOR_IMAGE = "pgvector/pgvector:pg17"
ALEMBIC_INI = (
    Path(__file__).resolve().parents[4]
    / "infrastructure"
    / "tools"
    / "call-engine"
    / "alembic.ini"
)


def pytest_collection_modifyitems(items: list[pytest.Item]) -> None:
    here = Path(__file__).parent
    for item in items:
        if here in Path(item.fspath).parents:
            item.add_marker(pytest.mark.integration)


@pytest.fixture(scope="session")
def database_url() -> Iterator[str]:
    try:
        from testcontainers.community.postgres import PostgresContainer

        container = PostgresContainer(PGVECTOR_IMAGE, driver="asyncpg")
        container.start()
    except Exception as exc:  # Docker missing or not running
        pytest.skip(f"integration tests need Docker: {exc}")

    url = container.get_connection_url()
    # Alembic's env.py reads the URL from settings, so point it here first.
    original_url = settings.database_url
    settings.database_url = url
    try:
        command.upgrade(Config(str(ALEMBIC_INI)), "head")
        yield url
    finally:
        settings.database_url = original_url
        container.stop()


@pytest.fixture
async def session(database_url: str) -> AsyncIterator[AsyncSession]:
    engine = create_async_engine(database_url, poolclass=NullPool)
    async with engine.connect() as connection:
        transaction = await connection.begin()
        db_session = AsyncSession(
            bind=connection,
            join_transaction_mode="create_savepoint",
            expire_on_commit=False,
        )
        try:
            yield db_session
        finally:
            await db_session.close()
            await transaction.rollback()
    await engine.dispose()
