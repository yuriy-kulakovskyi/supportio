from abc import ABC, abstractmethod
from datetime import datetime


class Clock(ABC):
    """Port for the current time.

    Entities never stamp themselves: the service that creates one asks the
    clock, so the moment is decided by the caller and tests can pin it.
    """

    @abstractmethod
    def now(self) -> datetime:
        """The current time, timezone-aware in UTC."""
