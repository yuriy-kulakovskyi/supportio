"""Application-level embedding operations.

Delegates to an `EmbeddingProvider` port, so the other services never depend on
a particular embedding backend.
"""

from src.application.ports.embedding_provider import EmbeddingProvider
from src.domain.value_objects.embedding import Embedding


class EmbeddingService:
    def __init__(self, provider: EmbeddingProvider) -> None:
        self._provider = provider

    @property
    def model(self) -> str:
        return self._provider.model

    @property
    def dimensions(self) -> int:
        return self._provider.dimensions

    async def embed_query(self, query: str) -> Embedding:
        return await self._provider.embed_query(query)

    async def embed_documents(self, texts: list[str]) -> list[Embedding]:
        if not texts:
            return []
        return await self._provider.embed_documents(texts)
