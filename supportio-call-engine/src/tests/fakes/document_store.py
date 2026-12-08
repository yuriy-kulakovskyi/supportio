from src.application.ports.document_store import DocumentStore
from src.domain.errors.knowledge import UnreadableDocumentError


class FakeDocumentStore(DocumentStore):
    """Documents by key; a key holding bytes that aren't UTF-8 is unreadable,
    and a missing key fails like an unreachable store."""

    def __init__(self, documents: dict[str, str | bytes] | None = None) -> None:
        self.documents: dict[str, str | bytes] = dict(documents or {})
        self.reads: list[str] = []

    async def read(self, key: str) -> str:
        self.reads.append(key)
        if key not in self.documents:
            raise KeyError(key)
        document = self.documents[key]
        if isinstance(document, bytes):
            try:
                return document.decode("utf-8")
            except UnicodeDecodeError:
                raise UnreadableDocumentError("not UTF-8") from None
        return document
