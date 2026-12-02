"""Use case: the outbox messages an operator wants to look at, newest first."""

from dataclasses import dataclass

from src.application.services.outbox_service import OutboxService
from src.domain.entities.outbox_message import STATUSES, OutboxMessage

MAX_LIMIT = 500


class UnknownStatusError(ValueError):
    def __init__(self, status: str) -> None:
        super().__init__(
            f"unknown status {status!r} (expected one of: {', '.join(STATUSES)})"
        )


@dataclass(frozen=True, slots=True)
class ListOutboxMessagesQuery:
    status: str | None = None
    limit: int = 50


class ListOutboxMessagesUseCase:
    def __init__(self, outbox: OutboxService) -> None:
        self._outbox = outbox

    async def execute(self, query: ListOutboxMessagesQuery) -> list[OutboxMessage]:
        if query.status is not None and query.status not in STATUSES:
            raise UnknownStatusError(query.status)
        limit = max(1, min(query.limit, MAX_LIMIT))
        return await self._outbox.list(status=query.status, limit=limit)
