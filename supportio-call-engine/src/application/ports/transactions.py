from abc import ABC, abstractmethod
from contextlib import AbstractAsyncContextManager


class Transactions(ABC):
    """Port for undoing part of a unit of work without losing the rest.

    The worker runs a message's work and then records how it went, in one
    transaction. If the work fails half-way, its writes must go -- but the
    record of the failure must stay, or the message would be retried
    without ever counting the attempt.
    """

    @abstractmethod
    def savepoint(self) -> AbstractAsyncContextManager[None]:
        """Writes inside are kept on a clean exit, and undone on an exception,
        which is re-raised; writes made before the block are untouched."""
