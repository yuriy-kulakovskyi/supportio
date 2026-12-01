"""The statement timeout the app's engine applies actually reaches Postgres.

Built the same way `src.infrastructure.db.session` builds the app's engine,
but with a limit short enough to trip in a test.
"""

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

from src.infrastructure.db.session import statement_timeout_connect_args


async def test_a_statement_over_the_limit_is_cancelled(database_url: str):
    engine = create_async_engine(
        database_url,
        poolclass=NullPool,
        connect_args=statement_timeout_connect_args(100),
    )
    try:
        async with engine.connect() as connection:
            with pytest.raises(DBAPIError, match="statement timeout"):
                await connection.execute(text("SELECT pg_sleep(1)"))
    finally:
        await engine.dispose()


async def test_a_statement_within_the_limit_runs(database_url: str):
    engine = create_async_engine(
        database_url,
        poolclass=NullPool,
        connect_args=statement_timeout_connect_args(100),
    )
    try:
        async with engine.connect() as connection:
            result = await connection.execute(text("SHOW statement_timeout"))
            assert result.scalar_one() == "100ms"
    finally:
        await engine.dispose()
