from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from src.application.ports.locks import Locks


class PostgresAdvisoryLocks(Locks):
    """Transaction-scoped Postgres advisory locks on the request's session.

    `pg_advisory_xact_lock` is released by COMMIT or ROLLBACK, not when the
    `async with` block ends. That is the point: a second writer must wait
    until the first one's rows are committed and visible, not merely until
    the first one has flushed them inside a transaction it cannot see.
    """

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    @asynccontextmanager
    async def hold(self, *keys: str) -> AsyncIterator[None]:
        for key in sorted(set(keys)):
            await self._session.execute(
                text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"),
                {"key": key},
            )
        yield
