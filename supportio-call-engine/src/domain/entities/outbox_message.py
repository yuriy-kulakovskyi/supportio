"""Follow-up work written next to the row that caused it, done later by the worker.

The webhook writes the call and its outbox rows in one transaction, so the
work exists exactly when the call does. A separate process then picks the
rows up: jobs are run here, events are sent on to other services.
"""

import uuid
from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any

from src.domain.errors.outbox import InvalidMessagePayloadError

KIND_JOB = "job"
KIND_EVENT = "event"
KINDS = (KIND_JOB, KIND_EVENT)

STATUS_PENDING = "pending"
STATUS_PROCESSING = "processing"
STATUS_DONE = "done"
STATUS_FAILED = "failed"
STATUSES = (STATUS_PENDING, STATUS_PROCESSING, STATUS_DONE, STATUS_FAILED)

# How one attempt at a message ended.
RESULT_DONE = "done"
RESULT_RETRY = "retry"
RESULT_FAILED = "failed"
# Not tried yet: an event waiting for the jobs of the same call.
RESULT_DEFERRED = "deferred"

# Every type this service writes. Anything else in the table is not ours to
# guess at: it fails straight away, and is counted as "other" in metrics.
JOB_EXTRACT_BOTTLENECKS = "extract_bottlenecks"
JOB_LEARN_CALLER_PROFILE = "learn_caller_profile"
EVENT_CALL_RECORDED = "call.recorded"
JOB_TYPES = frozenset({JOB_EXTRACT_BOTTLENECKS, JOB_LEARN_CALLER_PROFILE})
EVENT_TYPES = frozenset({EVENT_CALL_RECORDED})
KNOWN_TYPES = JOB_TYPES | EVENT_TYPES

# Retry backoff: 30 s doubled per attempt, never longer than an hour. A
# dependency that is down for a while is retried less and less often, but a
# message never waits so long that a fixed outage leaves it stranded for days.
RETRY_BASE_DELAY = timedelta(seconds=30)
RETRY_MAX_DELAY = timedelta(hours=1)
DEFAULT_MAX_ATTEMPTS = 8
# How long an event waits before looking again at the jobs it follows.
EVENT_WAIT_DELAY = timedelta(seconds=30)


def retry_delay(attempts: int) -> timedelta:
    """How long to wait before the next try, after `attempts` tries so far."""
    # The exponent is capped too (2**7 * 30 s is past the hour already), so a
    # huge attempt count cannot overflow a timedelta.
    exponent = min(max(attempts, 0), 7)
    return min(RETRY_BASE_DELAY * 2**exponent, RETRY_MAX_DELAY)


@dataclass(slots=True)
class OutboxMessage:
    kind: str
    type: str
    # Ids only, never transcripts or personal text: whoever handles the
    # message reads the current row it points at.
    payload: dict[str, Any]

    # Messages with the same type and key are one piece of work while one of
    # them is still pending; the call id, for everything about one call.
    dedupe_key: str | None = None

    status: str = STATUS_PENDING
    # Tries started so far, the one in progress included.
    attempts: int = 0
    # Not picked up before this moment: the retry backoff.
    available_at: datetime | None = None
    # A claim that runs past this moment is treated as abandoned.
    locked_until: datetime | None = None
    # A short code -- an exception's class name -- never exception text,
    # which can carry personal data.
    last_error: str | None = None
    processed_at: datetime | None = None

    id: uuid.UUID = field(default_factory=uuid.uuid4)
    # Set by the service that creates the entity, from its Clock; never
    # defaulted here or by the database, so the caller decides the moment.
    # For an event this is also when it occurred.
    created_at: datetime = field(kw_only=True)

    def has_attempts_left(self, max_attempts: int) -> bool:
        return self.attempts < max_attempts


def payload_uuid(payload: Mapping[str, Any], key: str) -> uuid.UUID:
    """A required id from a message payload.

    A message without a usable id can never succeed, however often it is
    retried, so this raises the permanent error rather than a plain one.
    """
    raw = payload.get(key)
    try:
        return uuid.UUID(str(raw))
    except ValueError:
        raise InvalidMessagePayloadError(key) from None
