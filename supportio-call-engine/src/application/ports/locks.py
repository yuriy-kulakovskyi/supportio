from abc import ABC, abstractmethod
from contextlib import AbstractAsyncContextManager


class Locks(ABC):
    """Port for exclusive, named locks that serialise concurrent writers.

    Two requests that check for a row and then insert it can both see "not
    there yet"; holding a lock on the row's natural key around the whole
    check-then-write makes the second one wait and then see the first's row.
    """

    @abstractmethod
    def hold(self, *keys: str) -> AbstractAsyncContextManager[None]:
        """Hold every lock in `keys` for the rest of the current unit of work.

        Keys are taken in a fixed order, so two callers asking for the same
        keys in a different order can never deadlock each other.
        """
