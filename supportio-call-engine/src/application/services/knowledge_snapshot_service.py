"""Knowledge snapshots from the business service: reading their documents,
and making sure only a newer one is ever applied, one at a time."""

from contextlib import AbstractAsyncContextManager
from datetime import datetime

from src.application.ports.clock import Clock
from src.application.ports.document_store import DocumentStore
from src.application.ports.locks import Locks
from src.domain.entities.knowledge_snapshot import KnowledgeSnapshot
from src.domain.value_objects.business import BusinessSlug
from src.infrastructure.repositories.knowledge_snapshot_repository import (
    KnowledgeSnapshotRepository,
)


class KnowledgeSnapshotService:
    def __init__(
        self,
        repository: KnowledgeSnapshotRepository,
        documents: DocumentStore,
        locks: Locks,
        clock: Clock,
    ) -> None:
        self._repository = repository
        self._documents = documents
        self._locks = locks
        self._clock = clock

    def lock(self, business_id: BusinessSlug) -> AbstractAsyncContextManager[None]:
        """Held around the stale check and the write: two deliveries of
        snapshots for one business can't both pass the check and then apply
        in the wrong order."""
        return self._locks.hold(f"knowledge-snapshot:{business_id}")

    async def is_stale(self, business_id: BusinessSlug, updated_at: datetime) -> bool:
        applied = await self._repository.get(business_id)
        return applied is not None and applied.is_stale(updated_at)

    async def record(self, business_id: BusinessSlug, updated_at: datetime) -> None:
        applied = await self._repository.get(business_id)
        if applied is None:
            applied = KnowledgeSnapshot(
                business_id=business_id,
                updated_at=updated_at,
                created_at=self._clock.now(),
            )
        else:
            applied.advance(updated_at)
        await self._repository.save(applied)

    async def read_document(self, key: str) -> str:
        return await self._documents.read(key)
