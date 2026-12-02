"""Sending events to the services that consume them."""

from collections.abc import Mapping
from typing import Any

from src.application.ports.event_publisher import EventPublisher
from src.domain.entities.outbox_message import OutboxMessage
from src.domain.value_objects.event_envelope import EventEnvelope


class EventService:
    def __init__(self, publisher: EventPublisher) -> None:
        self._publisher = publisher

    async def publish(
        self, message: OutboxMessage, payload: Mapping[str, Any]
    ) -> EventEnvelope:
        """Send `payload` as the event `message` stands for.

        The event's id is the outbox row's, so every re-send of it -- after a
        crash, or a retry -- carries the same id for consumers to drop.
        """
        envelope = EventEnvelope(
            event_id=message.id,
            type=message.type,
            occurred_at=message.created_at,
            payload=payload,
        )
        await self._publisher.publish(envelope)
        return envelope
