"""Use case: hand claimed messages back without processing them.

For a worker that is stopping half-way through a batch: what it had not
started on goes back to pending straight away, instead of waiting out the
lease, and without using up one of its attempts.
"""

import logging

from src.application.services.outbox_service import OutboxService
from src.domain.entities.outbox_message import OutboxMessage

logger = logging.getLogger(__name__)


class ReleaseOutboxMessagesUseCase:
    def __init__(self, outbox: OutboxService) -> None:
        self._outbox = outbox

    async def execute(self, messages: list[OutboxMessage]) -> int:
        if not messages:
            return 0
        released = await self._outbox.release(messages)
        logger.info("Released %d unprocessed outbox message(s)", released)
        return released
