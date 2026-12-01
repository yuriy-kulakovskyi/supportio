import uuid
from dataclasses import dataclass, field
from datetime import datetime

from src.domain.value_objects.embedding import Embedding
from src.domain.value_objects.phone import E164Number


@dataclass(slots=True)
class Call:
    """A finished conversation, kept so later calls can refer back to it."""

    agent_id: uuid.UUID
    vapi_call_id: str

    # Who rang in. Absent when the caller withheld their number.
    caller_number: E164Number | None = None

    transcript: str = ""
    summary: str | None = None

    # What gets matched on recall: None when there was nothing worth storing.
    embedding: Embedding | None = None

    started_at: datetime | None = None
    ended_at: datetime | None = None

    id: uuid.UUID = field(default_factory=uuid.uuid4)
    # Set by the service that creates the entity, from its Clock; never
    # defaulted here or by the database, so the caller decides the moment.
    created_at: datetime = field(kw_only=True)
    updated_at: datetime | None = None

    @property
    def memory_text(self) -> str:
        """What a later call should be reminded of: the gist, not every word."""
        return (self.summary or self.transcript).strip()

    def is_recallable(self) -> bool:
        return bool(self.memory_text) and self.caller_number is not None

    @property
    def duration_seconds(self) -> float | None:
        if self.started_at is None or self.ended_at is None:
            return None
        return (self.ended_at - self.started_at).total_seconds()


@dataclass(frozen=True, slots=True)
class CallMatch:
    """A past call retrieved by similarity search."""

    call: Call
    distance: float

    @property
    def similarity(self) -> float:
        return 1.0 - self.distance
