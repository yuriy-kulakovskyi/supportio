"""The wrapper every event this service sends travels in.

Also the contract with the services that consume the events: they
deduplicate on `event_id`, and refuse a `version` they do not know.
"""

import uuid
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime
from typing import Any

ENVELOPE_VERSION = 1


@dataclass(frozen=True, slots=True)
class EventEnvelope:
    # The outbox row's id: a re-sent event keeps it, so a consumer that sees
    # it twice can tell.
    event_id: uuid.UUID
    type: str
    # When the thing happened -- the outbox row was written with it -- not
    # when it was finally sent.
    occurred_at: datetime
    payload: Mapping[str, Any]
    version: int = ENVELOPE_VERSION

    def to_dict(self) -> dict[str, Any]:
        return {
            "event_id": str(self.event_id),
            "type": self.type,
            "version": self.version,
            "occurred_at": self.occurred_at.isoformat(),
            "payload": dict(self.payload),
        }
