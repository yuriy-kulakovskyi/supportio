"""Why a knowledge snapshot from the business service can never be applied.

Domain errors rather than service ones: the message handler that turns them
into an unreadable message may only see the domain and the use cases. Their
text names sizes and limits only, never the documents' content.
"""


class KnowledgeSnapshotError(ValueError):
    """Applying the snapshot again would fail the same way."""


class KnowledgeSnapshotTooLargeError(KnowledgeSnapshotError):
    def __init__(self, what: str, size: int, limit: int) -> None:
        super().__init__(f"Knowledge snapshot too large: {size} {what}, limit {limit}")


class UnreadableDocumentError(KnowledgeSnapshotError):
    """A document that is there but can never be read as text (not UTF-8).

    Reading again won't change it, unlike a store that is briefly down.
    """
