"""Fake embedding and LLM providers: deterministic, offline, inspectable."""

import hashlib
import math

from src.application.ports.embedding_provider import EmbeddingProvider
from src.application.ports.llm_provider import LLMProvider
from src.domain.value_objects.embedding import Embedding

FAKE_MODEL = "fake-embedding-model"
FAKE_DIMENSIONS = 3

# The direction every query embeds to unless a test says otherwise, so a
# test can place documents at an exact similarity with `at_similarity`.
QUERY_DIRECTION = (1.0, 0.0, 0.0)


def at_similarity(similarity: float) -> list[float]:
    """A unit vector whose cosine similarity to `QUERY_DIRECTION` is exact."""
    return [similarity, math.sqrt(max(0.0, 1.0 - similarity**2)), 0.0]


def embedding_at(similarity: float) -> Embedding:
    return Embedding.of(at_similarity(similarity), FAKE_MODEL)


class FakeEmbeddingProvider(EmbeddingProvider):
    """Same text, same vector -- and every text it was asked about is recorded.

    Queries embed to `QUERY_DIRECTION` and documents to a hash-derived vector,
    unless `vectors` pins a specific text to a specific vector.
    """

    def __init__(
        self, vectors: dict[str, list[float]] | None = None, ready: bool = True
    ) -> None:
        self._vectors = dict(vectors or {})
        self._ready = ready
        self.query_texts: list[str] = []
        self.document_texts: list[str] = []

    @property
    def model(self) -> str:
        return FAKE_MODEL

    @property
    def dimensions(self) -> int:
        return FAKE_DIMENSIONS

    @property
    def is_ready(self) -> bool:
        return self._ready

    async def warmup(self) -> None:
        self._ready = True

    async def embed_query(self, text: str) -> Embedding:
        self.query_texts.append(text)
        return Embedding.of(self._vectors.get(text, list(QUERY_DIRECTION)), FAKE_MODEL)

    async def embed_documents(self, texts: list[str]) -> list[Embedding]:
        self.document_texts.extend(texts)
        return [
            Embedding.of(self._vectors.get(t) or self._hashed(t), FAKE_MODEL)
            for t in texts
        ]

    @staticmethod
    def _hashed(text: str) -> list[float]:
        digest = hashlib.sha256(text.encode()).digest()
        return [b / 255 + 0.01 for b in digest[:FAKE_DIMENSIONS]]


class FakeLLMProvider(LLMProvider):
    """Replies from a queue and records every prompt it was given."""

    def __init__(self, replies: list[str] | None = None) -> None:
        self._replies = list(replies or [])
        self.prompts: list[tuple[str, str]] = []

    @property
    def model(self) -> str:
        return "fake-llm"

    async def complete_json(
        self, system: str, user: str, temperature: float = 0.2
    ) -> str:
        self.prompts.append((system, user))
        if not self._replies:
            raise AssertionError("FakeLLMProvider called more times than expected")
        return self._replies.pop(0)
