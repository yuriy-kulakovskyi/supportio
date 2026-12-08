import hashlib
import uuid
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.embedding import Embedding


@dataclass(slots=True)
class Knowledge:
    """One embedded chunk of a knowledge base.

    Owned by the business when it has one, so every agent of that business
    answers from it. A chunk without a business belongs to its agent alone.
    At least one of the two is always set.
    """

    content: str
    embedding: Embedding

    business_id: BusinessSlug | None = None
    # Who it was loaded for. Optional once a business owns it: the business
    # knowledge outlives any one of its agents.
    agent_id: uuid.UUID | None = None

    title: str | None = None
    source: str | None = None
    chunk_index: int = 0
    metadata: dict[str, Any] = field(default_factory=dict)

    id: uuid.UUID = field(default_factory=uuid.uuid4)
    # Set by the service that creates the entity, from its Clock; never
    # defaulted here or by the database, so the caller decides the moment.
    created_at: datetime = field(kw_only=True)
    updated_at: datetime | None = None

    def __post_init__(self) -> None:
        if self.business_id is None and self.agent_id is None:
            raise ValueError("knowledge needs a business or an agent to belong to")

    @property
    def embedding_model(self) -> str:
        return self.embedding.model

    @property
    def content_hash(self) -> str:
        return self.hash_content(self.content)

    @staticmethod
    def hash_content(content: str) -> str:
        """Identifies a chunk's text, so an unchanged chunk keeps its
        embedding when a snapshot replaces the knowledge around it."""
        return hashlib.sha256(content.encode("utf-8")).hexdigest()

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
