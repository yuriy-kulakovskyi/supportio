from abc import ABC, abstractmethod

from src.domain.value_objects.event_envelope import EventEnvelope


class EventPublisher(ABC):
    """Port for sending an event to the services that consume it.

    At least once: the worker re-sends an event whose outcome it did not get
    to record, so a consumer must deduplicate on `event_id`. Raising means
    "not sent"; the worker retries it later.
    """

    @abstractmethod
    async def publish(self, envelope: EventEnvelope) -> None: ...
