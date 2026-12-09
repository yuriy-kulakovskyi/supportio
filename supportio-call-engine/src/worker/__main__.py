"""The worker: runs the follow-up work the webhook queued, sends events, and
applies the portal's messages (agent changes, knowledge snapshots, deleted
resolved cases) from SQS.

    uv run python -m src.worker

Runs until SIGTERM or SIGINT, then finishes the message in hand, hands the
rest of its batch back and exits 0. Several can run side by side: each
claims rows the others do not hold.

Reads the portal's queue only when SQS_INBOUND_QUEUE_URL is set; without it
messages wait on the queue. With it, S3_KNOWLEDGE_BUCKET is required too, and
the embedding model is loaded before the first message.

Serves its own Prometheus metrics on WORKER_METRICS_PORT, and touches
WORKER_HEARTBEAT_FILE on every loop for a health check to read.
"""

import asyncio
import logging
import signal
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

import boto3
from prometheus_client import start_http_server

from src.application.handlers.messages.inbound_handler import (
    InboundMessageHandler,
    InboundUseCases,
)
from src.config import settings
from src.infrastructure.configs import configure_logging
from src.infrastructure.db.session import async_session_factory, engine
from src.infrastructure.dependencies import (
    build_claim_outbox_batch,
    build_deactivate_agent,
    build_delete_resolved_case,
    build_get_outbox_stats,
    build_process_outbox_message,
    build_release_outbox_messages,
    build_replace_business_knowledge,
    build_upsert_agent_from_business,
    get_document_store,
    get_embedding_provider,
    get_log_context,
)
from src.infrastructure.messaging.sqs_consumer import SqsConsumer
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


@asynccontextmanager
async def inbound_unit_of_work() -> AsyncIterator[InboundUseCases]:
    """One portal message: one session, one transaction, its own log scope
    so the ids bound for one message never reach the next."""
    with get_log_context().request_scope():
        async with async_session_factory() as session:
            yield InboundUseCases(
                upsert=build_upsert_agent_from_business(session),
                deactivate=build_deactivate_agent(session),
                replace_knowledge=build_replace_business_knowledge(session),
                delete_resolved_case=build_delete_resolved_case(session),
            )
            await session.commit()


def inbound_consumer() -> SqsConsumer | None:
    if not settings.sqs_inbound_queue_url:
        logger.info("SQS_INBOUND_QUEUE_URL is unset: portal messages are not read")
        return None
    if not settings.aws_region:
        raise RuntimeError("AWS_REGION is required to read SQS_INBOUND_QUEUE_URL")
    # Fails now, not on the first knowledge snapshot, when the bucket is unset.
    get_document_store()
    return SqsConsumer(
        boto3.client("sqs", region_name=settings.aws_region),
        settings.sqs_inbound_queue_url,
        InboundMessageHandler(inbound_unit_of_work),
        wait_seconds=settings.sqs_wait_seconds,
        visibility_seconds=settings.sqs_visibility_seconds,
        extend_every_seconds=settings.sqs_visibility_extend_seconds,
    )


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
    consumer = inbound_consumer()
    if consumer is not None:
        # About 1 GB, loaded once: the first snapshot should not pay for it
        # while its message's visibility runs.
        await get_embedding_provider().warmup()

    def stop() -> None:
        worker.stop()
        if consumer is not None:
            consumer.stop()

    loop = asyncio.get_running_loop()
    for signum in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(signum, stop)

    logger.info(
        "Outbox worker started (batch %d, poll %.1f s, metrics on :%d)",
        settings.worker_batch_size,
        settings.worker_poll_seconds,
        settings.worker_metrics_port,
    )
    try:
        await asyncio.gather(
            worker.run(), *([consumer.run()] if consumer is not None else [])
        )
    finally:
        await engine.dispose()
    logger.info("Outbox worker stopped")


if __name__ == "__main__":
    asyncio.run(main())
