"""Prometheus metrics of the outbox worker.

A registry of its own rather than the API's: the worker is a separate
process with its own /metrics, and the API's families would only show up
there as zeros. The same rule on labels holds as in `metrics.py` -- values
come from fixed lists only, anything else is "other".
"""

from prometheus_client import CollectorRegistry, Counter, Gauge, Histogram

from src.domain.entities.outbox_message import KINDS, KNOWN_TYPES

OTHER = "other"


def kind_label(kind: str) -> str:
    return kind if kind in KINDS else OTHER


def type_label(message_type: str) -> str:
    return message_type if message_type in KNOWN_TYPES else OTHER


class WorkerMetrics:
    def __init__(self, registry: CollectorRegistry | None = None) -> None:
        self.registry = registry or CollectorRegistry()
        self.messages = Counter(
            "outbox_messages_total",
            "Outbox messages processed, by kind, type and how the attempt ended.",
            ["kind", "type", "result"],
            registry=self.registry,
        )
        self.processing_duration = Histogram(
            "outbox_processing_seconds",
            "Time one attempt at an outbox message took, whatever its result.",
            ["kind", "type"],
            # Jobs call an LLM: seconds to tens of seconds, not milliseconds.
            buckets=(0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 20, 30, 60, 120),
            registry=self.registry,
        )
        self.pending = Gauge(
            "outbox_pending",
            "Outbox messages waiting to be processed, retries in backoff included.",
            registry=self.registry,
        )
        self.failed = Gauge(
            "outbox_failed",
            "Outbox messages given up on, kept for an operator to inspect.",
            registry=self.registry,
        )
        self.oldest_pending = Gauge(
            "outbox_oldest_pending_seconds",
            "How long the oldest due outbox message has waited to be picked up.",
            registry=self.registry,
        )

    def observe_message(
        self, kind: str, message_type: str, result: str, seconds: float
    ) -> None:
        kind, message_type = kind_label(kind), type_label(message_type)
        self.messages.labels(kind=kind, type=message_type, result=result).inc()
        self.processing_duration.labels(kind=kind, type=message_type).observe(seconds)

    def set_backlog(
        self, *, pending: int, failed: int, oldest_pending_seconds: float | None
    ) -> None:
        self.pending.set(pending)
        self.failed.set(failed)
        self.oldest_pending.set(oldest_pending_seconds or 0.0)
