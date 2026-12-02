"""Use case: take a batch of due outbox messages for this worker to process."""

from dataclasses import dataclass

from src.application.services.outbox_service import OutboxService
from src.domain.entities.outbox_message import OutboxMessage


@dataclass(frozen=True, slots=True)
class ClaimOutboxBatchCommand:
    kind: str
    limit: int


class ClaimOutboxBatchUseCase:
    def __init__(self, outbox: OutboxService) -> None:
        self._outbox = outbox

    async def execute(self, command: ClaimOutboxBatchCommand) -> list[OutboxMessage]:
        """Claimed for the lease; the caller commits before processing any,
        so a claim is never held by an open transaction it waits on."""
        return await self._outbox.claim(command.kind, max(1, command.limit))
