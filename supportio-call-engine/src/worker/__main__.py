"""The outbox worker: runs the follow-up work the webhook queued, and sends events.

    uv run python -m src.worker

Runs until SIGTERM or SIGINT, then finishes the message in hand, hands the
rest of its batch back and exits 0. Several can run side by side: each
claims rows the others do not hold.

Serves its own Prometheus metrics on WORKER_METRICS_PORT, and touches
WORKER_HEARTBEAT_FILE on every loop for a health check to read.
"""

import asyncio
import logging
import signal
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from prometheus_client import start_http_server

from src.config import settings
from src.infrastructure.configs import configure_logging
from src.infrastructure.db.session import async_session_factory, engine
from src.infrastructure.dependencies import (
    build_claim_outbox_batch,
    build_get_outbox_stats,
    build_process_outbox_message,
    build_release_outbox_messages,
    get_log_context,
)
from src.infrastructure.metrics.worker_metrics import WorkerMetrics
from src.worker.runner import Worker, WorkerUseCases

logger = logging.getLogger("src.worker")


@asynccontextmanager
async def unit_of_work() -> AsyncIterator[WorkerUseCases]:
    """One session, one transaction: committed on a clean exit only.

    An exception skips the commit, and closing the session rolls it back.
    """
    async with async_session_factory() as session:
        yield WorkerUseCases(
            claim=build_claim_outbox_batch(session),
            process=build_process_outbox_message(session),
            release=build_release_outbox_messages(session),
            stats=build_get_outbox_stats(session),
        )
        await session.commit()


class Heartbeat:
    def __init__(self, path: str) -> None:
        self._path = Path(path)
        self._warned = False

    def __call__(self) -> None:
        try:
            self._path.touch()
        except OSError:
            # Once: an unwritable path does not change between loops.
            if not self._warned:
                logger.warning("Cannot touch the heartbeat file %s", self._path)
                self._warned = True


async def main() -> None:
    configure_logging()

    metrics = WorkerMetrics()
    start_http_server(settings.worker_metrics_port, registry=metrics.registry)

    worker = Worker(
        unit_of_work,
        batch_size=settings.worker_batch_size,
        poll_seconds=settings.worker_poll_seconds,
        stale_warning_seconds=settings.outbox_stale_warning_seconds,
        metrics=metrics,
        heartbeat=Heartbeat(settings.worker_heartbeat_file),
        log_scope=get_log_context().request_scope,
    )
    loop = asyncio.get_running_loop()
    for signum in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(signum, worker.stop)

    logger.info(
        "Outbox worker started (batch %d, poll %.1f s, metrics on :%d)",
        settings.worker_batch_size,
        settings.worker_poll_seconds,
        settings.worker_metrics_port,
    )
    try:
        await worker.run()
    finally:
        await engine.dispose()
    logger.info("Outbox worker stopped")


if __name__ == "__main__":
    asyncio.run(main())
