"""Contract for turning an outbox event row into the payload that is sent.

The row holds ids only; the payload is built when the event goes out, from
the rows as they are then. Builders are use-case machinery, like jobs: they
call services, and never log.
"""

from abc import ABC, abstractmethod
from collections.abc import Mapping
from typing import Any


class EventBuilder(ABC):
    @property
    @abstractmethod
    def type(self) -> str: ...

    @abstractmethod
    async def build(self, payload: Mapping[str, Any]) -> dict[str, Any] | None:
        """The event's payload, or None when there is nothing the consumer
        would take: what it is about no longer exists, or lacks what the
        contract requires. Nothing to retry either way."""
