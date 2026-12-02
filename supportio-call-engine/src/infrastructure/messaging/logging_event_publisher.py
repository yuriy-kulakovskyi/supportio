"""An event publisher that only writes a log line.

Stands in until a real broker is wired in, so the whole outbox path -- the
row, the claim, the payload built at send time, the retry on failure -- runs
end to end in the meantime.
"""

import logging

from src.application.ports.event_publisher import EventPublisher
from src.domain.value_objects.event_envelope import EventEnvelope

logger = logging.getLogger(__name__)


class LoggingEventPublisher(EventPublisher):
    async def publish(self, envelope: EventEnvelope) -> None:
        # The type and id only: the payload carries a caller's number and a
        # summary of what they said.
        logger.info("Published event %s %s", envelope.type, envelope.event_id)
