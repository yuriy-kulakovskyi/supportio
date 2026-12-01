import uuid
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from src.domain.value_objects.embedding import Embedding


@dataclass(slots=True)
class Knowledge:
    """One embedded chunk of an agent's knowledge base."""

    agent_id: uuid.UUID
    content: str
    embedding: Embedding

    title: str | None = None
    source: str | None = None
    chunk_index: int = 0
    metadata: dict[str, Any] = field(default_factory=dict)

    id: uuid.UUID = field(default_factory=uuid.uuid4)
    # Set by the service that creates the entity, from its Clock; never
    # defaulted here or by the database, so the caller decides the moment.
    created_at: datetime = field(kw_only=True)
    updated_at: datetime | None = None

    @property
    def embedding_model(self) -> str:
        return self.embedding.model

    def reembed(self, embedding: Embedding) -> None:
        self.embedding = embedding


@dataclass(frozen=True, slots=True)
class KnowledgeMatch:
    """A knowledge chunk retrieved by similarity search."""

    knowledge: Knowledge
    distance: float

    @property
    def similarity(self) -> float:
        return 1.0 - self.distance
