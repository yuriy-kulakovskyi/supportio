from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from src.application.ports.transactions import Transactions


class FakeTransactions(Transactions):
    """Counts savepoints and how they ended; undoes nothing.

    The fake repositories have no transaction to roll back. What a savepoint
    really undoes is checked against Postgres in the integration tests.
    """

    def __init__(self) -> None:
        self.opened = 0
        self.rolled_back = 0

    @asynccontextmanager
    async def savepoint(self) -> AsyncIterator[None]:
        self.opened += 1
        try:
            yield
        except BaseException:
            self.rolled_back += 1
            raise
