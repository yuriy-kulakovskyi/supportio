from collections.abc import AsyncGenerator
from typing import Any

from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from src.config import settings


def statement_timeout_connect_args(timeout_ms: int) -> dict[str, Any]:
    """asyncpg connect arguments that cap every statement on the connection.

    Set per connection rather than per role, so it only binds engines built
    with it. Alembic's `migrations/env.py` builds its own engine and never
    uses this one: long index builds there must not be cut off.
    """
    return {"server_settings": {"statement_timeout": str(timeout_ms)}}


engine = create_async_engine(
    settings.database_url,
    pool_pre_ping=True,
    future=True,
    connect_args=statement_timeout_connect_args(settings.db_statement_timeout_ms),
)

async_session_factory = async_sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


async def get_session() -> AsyncGenerator[AsyncSession]:
    """FastAPI dependency yielding a transactional session."""
    async with async_session_factory() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
