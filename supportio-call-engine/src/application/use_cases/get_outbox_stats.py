"""Use case: how much work is waiting in the outbox, and for how long."""

import logging
from dataclasses import dataclass

from src.application.services.outbox_service import OutboxService, OutboxStats

logger = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class GetOutboxStatsQuery:
    # Log a warning when the oldest due message has waited longer than this;
    # None never warns. The worker asks for it, the admin CLI does not.
    warn_after_seconds: float | None = None


class GetOutboxStatsUseCase:
    def __init__(self, outbox: OutboxService) -> None:
        self._outbox = outbox

    async def execute(self, query: GetOutboxStatsQuery) -> OutboxStats:
        stats = await self._outbox.stats()
        waited = stats.oldest_pending_seconds
        if (
            query.warn_after_seconds is not None
            and waited is not None
            and waited > query.warn_after_seconds
        ):
            # Work is due but nobody is taking it: no worker running, or one
            # that cannot keep up.
            logger.warning(
                "Outbox backlog: the oldest of %d pending message(s) has waited "
                "%.0f s (threshold %.0f s)",
                stats.pending,
                waited,
                query.warn_after_seconds,
            )
        return stats
