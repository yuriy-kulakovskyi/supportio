"""Use case: apply a knowledge snapshot from the business service (the portal).

The snapshot is the business's whole knowledge: it replaces what the engine
had. Everything slow (reading, chunking, embedding) happens before anything
is written, so a failure partway leaves the previous knowledge in place.
"""

import logging
from dataclasses import dataclass
from datetime import datetime
from typing import Literal

from src.application.ports.log_context import LogContext
from src.application.services.chunking_service import ChunkingService
from src.application.services.knowledge_service import DocumentChunks, KnowledgeService
from src.application.services.knowledge_snapshot_service import (
    KnowledgeSnapshotService,
)
from src.domain.errors.knowledge import KnowledgeSnapshotTooLargeError
from src.domain.value_objects.business import BusinessSlug

logger = logging.getLogger(__name__)

ReplaceOutcome = Literal["applied", "stale"]


@dataclass(frozen=True, slots=True)
class SnapshotDocument:
    s3_key: str
    title: str
    source: str | None


@dataclass(frozen=True, slots=True)
class ReplaceBusinessKnowledgeCommand:
    business_id: BusinessSlug
    updated_at: datetime
    documents: list[SnapshotDocument]


class ReplaceBusinessKnowledgeUseCase:
    def __init__(
        self,
        knowledge: KnowledgeService,
        snapshots: KnowledgeSnapshotService,
        chunking: ChunkingService,
        log_context: LogContext,
        *,
        max_bytes: int,
        max_chunks: int,
    ) -> None:
        self._knowledge = knowledge
        self._snapshots = snapshots
        self._chunking = chunking
        self._log_context = log_context
        self._max_bytes = max_bytes
        self._max_chunks = max_chunks

    async def execute(self, command: ReplaceBusinessKnowledgeCommand) -> ReplaceOutcome:
        """Raises KnowledgeSnapshotTooLargeError or UnreadableDocumentError for
        a snapshot that can never be applied; any other error is worth
        another try."""
        business_id = command.business_id
        self._log_context.bind_business(business_id)

        # Cheap first look, so a redelivered snapshot embeds nothing.
        if await self._snapshots.is_stale(business_id, command.updated_at):
            logger.info("Stale knowledge snapshot dropped")
            return "stale"

        documents = await self._read(command.documents)
        built = await self._knowledge.build_business_knowledge(business_id, documents)

        async with self._snapshots.lock(business_id):
            # Again under the lock: a newer snapshot may have been applied
            # while this one was embedding.
            if await self._snapshots.is_stale(business_id, command.updated_at):
                logger.info("Knowledge snapshot overtaken while embedding, dropped")
                return "stale"
            await self._knowledge.replace_for_business(business_id, built.chunks)
            await self._snapshots.record(business_id, command.updated_at)

        logger.info(
            "Knowledge snapshot applied: %d document(s), %d chunk(s), %d embedded",
            len(documents),
            len(built.chunks),
            built.embedded,
        )
        return "applied"

    async def _read(self, documents: list[SnapshotDocument]) -> list[DocumentChunks]:
        """Every document as chunks, within the caps: the size is checked as
        each one arrives, so an oversized snapshot stops before it is all
        read, and the chunk count before anything is embedded."""
        read: list[DocumentChunks] = []
        size = 0
        chunk_count = 0
        for document in documents:
            text = await self._snapshots.read_document(document.s3_key)
            size += len(text.encode("utf-8"))
            if size > self._max_bytes:
                raise KnowledgeSnapshotTooLargeError("bytes", size, self._max_bytes)
            chunks = self._chunking.split(text)
            chunk_count += len(chunks)
            if chunk_count > self._max_chunks:
                raise KnowledgeSnapshotTooLargeError(
                    "chunks", chunk_count, self._max_chunks
                )
            read.append(DocumentChunks(document.title, document.source, chunks))
        return read
