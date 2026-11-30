from abc import ABC, abstractmethod

from src.domain.value_objects.embedding import Embedding


class EmbeddingProvider(ABC):
    """Port for whatever turns text into vectors.

    Queries and documents are separate operations on purpose: some models
    (E5 among them) embed the two asymmetrically, and that asymmetry is an
    adapter detail the application must not have to know about.
    """

    @property
    @abstractmethod
    def model(self) -> str: ...

    @property
    @abstractmethod
    def dimensions(self) -> int: ...

    @property
    @abstractmethod
    def is_ready(self) -> bool:
        """True once the provider can embed without a slow first load."""

    @abstractmethod
    async def embed_query(self, text: str) -> Embedding:
        """Embed a caller's question for retrieval."""

    @abstractmethod
    async def embed_documents(self, texts: list[str]) -> list[Embedding]:
        """Embed knowledge chunks for storage."""

    async def warmup(self) -> None:
        """Load whatever is expensive, before the first caller needs it."""
        return None
