"""Use case: an operator sends a failed outbox message round again.

The message becomes due now with its attempts reset, so a fixed cause gets
the full set of retries, not just the one left over.
"""

import logging
import uuid
from dataclasses import dataclass

from src.application.services.outbox_service import (
    RETRY_QUEUED,
    OutboxService,
    RetryRequest,
)

logger = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class RetryOutboxMessageCommand:
    message_id: uuid.UUID


class RetryOutboxMessageUseCase:
    def __init__(self, outbox: OutboxService) -> None:
        self._outbox = outbox

    async def execute(self, command: RetryOutboxMessageCommand) -> RetryRequest:
        request = await self._outbox.retry_now(command.message_id)
        if request.result == RETRY_QUEUED and request.message is not None:
            logger.info(
                "Outbox %s %s %s re-queued by an operator (was %s)",
                request.message.kind,
                request.message.type,
                command.message_id,
                request.message.status,
            )
        return request
