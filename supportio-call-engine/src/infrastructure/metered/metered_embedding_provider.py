"""An `EmbeddingProvider` decorator that times queries and document batches.

Everything else passes straight through: readiness in particular, which
/health/ready reads, must report the real model's state.
"""

from src.application.ports.embedding_provider import EmbeddingProvider
from src.domain.value_objects.embedding import Embedding
from src.infrastructure.metrics.metrics import (
    EMBEDDING_DOCUMENTS,
    EMBEDDING_QUERY,
    METRICS,
    Metrics,
)


class MeteredEmbeddingProvider(EmbeddingProvider):
    def __init__(self, inner: EmbeddingProvider, metrics: Metrics = METRICS) -> None:
        self._inner = inner
        self._metrics = metrics

    @property
    def model(self) -> str:
        return self._inner.model

    @property
    def dimensions(self) -> int:
        return self._inner.dimensions

    @property
    def is_ready(self) -> bool:
        return self._inner.is_ready

    async def warmup(self) -> None:
        await self._inner.warmup()

    async def embed_query(self, text: str) -> Embedding:
        with self._metrics.embedding_duration.labels(kind=EMBEDDING_QUERY).time():
            return await self._inner.embed_query(text)

    async def embed_documents(self, texts: list[str]) -> list[Embedding]:
        with self._metrics.embedding_duration.labels(kind=EMBEDDING_DOCUMENTS).time():
            return await self._inner.embed_documents(texts)
