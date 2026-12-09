"""Prometheus metrics: what the service exposes on /metrics.

Every label here takes its values from a short, fixed list -- event types we
know, tool names we registered, outcomes we define. Never an id, a phone
number or a business: each distinct label value is a new time series, and
one per call would grow without bound until the scraper falls over.

Metrics are measured at the edges (the webhook controller and the decorators
in `src.infrastructure.metered`), so no use case imports Prometheus.

One process, one registry: with several uvicorn workers each would report
its own counters, which needs prometheus-client's multiprocess mode.
"""

import time
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass

from prometheus_client import REGISTRY, CollectorRegistry, Counter, Histogram

# The server message types Vapi sends. Anything else -- a type Vapi adds
# later, or a malformed one -- is counted as "other" rather than trusted.
KNOWN_VAPI_EVENTS = frozenset(
    {
        "assistant-request",
        "conversation-update",
        "end-of-call-report",
        "function-call",
        "hang",
        "knowledge-base-request",
        "language-change-detected",
        "model-output",
        "phone-call-control",
        "speech-update",
        "status-update",
        "tool-calls",
        "transcript",
        "transfer-destination-request",
        "transfer-update",
        "user-interrupted",
        "voice-input",
    }
)
OTHER_EVENT = "other"

# Tool outcomes, so a dashboard can tell "the knowledge base had nothing"
# from "the knowledge base broke" from "the knowledge base was too slow".
OUTCOME_HIT = "hit"
OUTCOME_MISS = "miss"
OUTCOME_ERROR = "error"
OUTCOME_TIMEOUT = "timeout"

EMBEDDING_QUERY = "query"
EMBEDDING_DOCUMENTS = "documents"

WEBHOOK_STATUS_OK = "ok"
WEBHOOK_STATUS_ERROR = "error"
WEBHOOK_STATUS_UNAUTHORIZED = "unauthorized"
# An inbound call turned away before it started (withheld number, no agent).
WEBHOOK_STATUS_REFUSED = "refused"


def event_label(event_type: str | None) -> str:
    return event_type if event_type in KNOWN_VAPI_EVENTS else OTHER_EVENT


class Metrics:
    """The service's metrics, registered on one registry.

    A class rather than module-level globals so a test can build its own on
    a fresh `CollectorRegistry` and read exact values, untouched by whatever
    else ran in the process.
    """

    def __init__(self, registry: CollectorRegistry = REGISTRY) -> None:
        self.registry = registry
        self.webhook_requests = Counter(
            "vapi_webhook_requests_total",
            "Vapi webhook requests, by event type and how they ended.",
            ["event", "status"],
            registry=registry,
        )
        self.webhook_duration = Histogram(
            "vapi_webhook_duration_seconds",
            "Time to answer a Vapi webhook. Vapi waits on tool-calls replies.",
            ["event"],
            registry=registry,
        )
        self.tool_calls = Counter(
            "tool_calls_total",
            "Tool calls made by the voice agent, by tool and outcome.",
            ["tool", "outcome"],
            registry=registry,
        )
        self.tool_call_duration = Histogram(
            "tool_call_duration_seconds",
            "Time one tool call took, whatever its outcome.",
            ["tool"],
            registry=registry,
        )
        self.embedding_duration = Histogram(
            "embedding_duration_seconds",
            "Time to embed a caller's query or a batch of documents.",
            ["kind"],
            registry=registry,
        )


METRICS = Metrics()


@dataclass(slots=True)
class WebhookObservation:
    """What the controller learns about the request while handling it."""

    status: str = WEBHOOK_STATUS_OK


@contextmanager
def observe_webhook(
    event_type: str | None, metrics: Metrics = METRICS
) -> Iterator[WebhookObservation]:
    """Count and time one webhook request.

    The caller sets `status` from a fixed set of replies; an exception, a
    cancellation included, is counted as "error" and re-raised.
    """
    event = event_label(event_type)
    observation = WebhookObservation()
    started = time.perf_counter()
    try:
        yield observation
    except BaseException:
        observation.status = WEBHOOK_STATUS_ERROR
        raise
    finally:
        metrics.webhook_duration.labels(event=event).observe(
            time.perf_counter() - started
        )
        metrics.webhook_requests.labels(event=event, status=observation.status).inc()


def count_unauthorized_webhook(
    event_type: str | None, metrics: Metrics = METRICS
) -> None:
    """Count a webhook call refused before it was handled.

    Refused calls are never timed: they end before any work starts, and
    their near-zero durations would only skew the histogram.
    """
    metrics.webhook_requests.labels(
        event=event_label(event_type), status=WEBHOOK_STATUS_UNAUTHORIZED
    ).inc()
