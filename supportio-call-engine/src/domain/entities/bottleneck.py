import uuid
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.embedding import Embedding

# Where a resolved case came from. A call-learned case is replaced only by a
# later extraction of the same call; a business-entered one only by the
# business's next list of cases. Neither ever overwrites the other.
SOURCE_CALL = "call"
SOURCE_BUSINESS = "business"
SOURCES = frozenset({SOURCE_CALL, SOURCE_BUSINESS})


@dataclass(slots=True)
class Bottleneck:
    """A problem resolved before, kept so it can be resolved again."""

    problem: str
    resolution: str
    embedding: Embedding

    # The agent that learned it on a call; None for a case the business
    # entered itself, which no single agent learned.
    agent_id: uuid.UUID | None = None

    # Who this is shared with: every agent of that business. `agent_id` above
    # stays provenance. None means 'no business known', shared with its own
    # agent alone.
    business_id: BusinessSlug | None = None
    source: str = SOURCE_CALL

    # The call it was learned from. Null once that call is gone: the learning
    # outlives the raw transcript.
    call_id: uuid.UUID | None = None
    occurred_at: datetime | None = None
    metadata: dict[str, Any] = field(default_factory=dict)

    id: uuid.UUID = field(default_factory=uuid.uuid4)
    # Set by the service that creates the entity, from its Clock; never
    # defaulted here or by the database, so the caller decides the moment.
    created_at: datetime = field(kw_only=True)
    updated_at: datetime | None = None

    def __post_init__(self) -> None:
        if self.source not in SOURCES:
            raise ValueError(f"unknown resolved-case source {self.source!r}")
        if self.source == SOURCE_CALL and self.agent_id is None:
            raise ValueError("a case learned on a call needs the agent that learned it")
        if self.source == SOURCE_BUSINESS and self.business_id is None:
            raise ValueError("a case entered by a business needs that business")

    @property
    def embedding_model(self) -> str:
        return self.embedding.model

    @staticmethod
    def compose_memory_text(problem: str, resolution: str) -> str:
        """What gets embedded, before an entity exists to ask."""
        return f"{problem}\n{resolution}".strip()

    @property
    def memory_text(self) -> str:
        """What gets embedded and what a later call is reminded of."""
        return self.compose_memory_text(self.problem, self.resolution)


@dataclass(frozen=True, slots=True)
class BottleneckMatch:
    """A resolved case retrieved by similarity search."""

    bottleneck: Bottleneck
    distance: float

    @property
    def similarity(self) -> float:
        return 1.0 - self.distance
