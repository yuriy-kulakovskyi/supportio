import asyncio
from collections import defaultdict
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from src.application.ports.locks import Locks


class FakeLocks(Locks):
    """In-process locks that remember which keys each caller asked for.

    Unlike the Postgres ones they are released when the block ends: there is
    no transaction here to outlive it.
    """

    def __init__(self) -> None:
        self._locks: defaultdict[str, asyncio.Lock] = defaultdict(asyncio.Lock)
        self.held: list[tuple[str, ...]] = []

    @asynccontextmanager
    async def hold(self, *keys: str) -> AsyncIterator[None]:
        ordered = tuple(sorted(set(keys)))
        self.held.append(ordered)
        for key in ordered:
            await self._locks[key].acquire()
        try:
            yield
        finally:
            for key in reversed(ordered):
                self._locks[key].release()
