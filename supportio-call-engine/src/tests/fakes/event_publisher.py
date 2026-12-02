from src.application.ports.event_publisher import EventPublisher
from src.domain.value_objects.event_envelope import EventEnvelope


class RecordingEventPublisher(EventPublisher):
    """Keeps every envelope it was given; fails on demand, like a broker outage."""

    def __init__(self, *, failing: bool = False) -> None:
        self.published: list[EventEnvelope] = []
        self.failing = failing

    async def publish(self, envelope: EventEnvelope) -> None:
        if self.failing:
            raise ConnectionError("broker unavailable")
        self.published.append(envelope)
