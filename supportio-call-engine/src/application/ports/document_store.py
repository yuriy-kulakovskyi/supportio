from abc import ABC, abstractmethod


class DocumentStore(ABC):
    """Port for the documents the business service hands over (knowledge
    snapshots), stored outside this service."""

    @abstractmethod
    async def read(self, key: str) -> str:
        """The document's text. Raises UnreadableDocumentError when it is not
        UTF-8; any other error (missing, store unreachable) may pass on a
        later try."""
