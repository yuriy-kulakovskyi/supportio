from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from sqlalchemy.ext.asyncio import AsyncSession

from src.application.ports.transactions import Transactions


class SqlAlchemyTransactions(Transactions):
    """Savepoints on the unit of work's session.

    A failed statement aborts the whole Postgres transaction, and catching
    the Python exception does not undo that; rolling back to a savepoint
    does, so the session stays usable for what comes after.
    """

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    @asynccontextmanager
    async def savepoint(self) -> AsyncIterator[None]:
        async with self._session.begin_nested():
            yield
