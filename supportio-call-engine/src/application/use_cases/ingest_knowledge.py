"""Use case: split a text into chunks, embed them and store them as knowledge."""

import uuid
from dataclasses import dataclass, field
from typing import Any

from src.application.services.chunking_service import ChunkingService
from src.application.services.knowledge_service import KnowledgeService
from src.domain.entities.knowledge import Knowledge
from src.domain.value_objects.business import BusinessSlug


@dataclass(frozen=True, slots=True)
class IngestKnowledgeCommand:
    agent_id: uuid.UUID
    # Required, though None is legitimate: with a business the chunks are
    # shared by all its agents, without one they stay this agent's own. The
    # caller must decide rather than drift into either by omission.
    business_id: BusinessSlug | None
    text: str
    title: str | None = None
    source: str | None = None
    metadata: dict[str, Any] = field(default_factory=dict)
    # Replace what the same owner had (the business's knowledge, or the
    # agent's own without a business) rather than append to it.
    replace: bool = False


class IngestKnowledgeUseCase:
    def __init__(self, knowledge: KnowledgeService, chunking: ChunkingService) -> None:
        self._knowledge = knowledge
        self._chunking = chunking

    async def execute(self, command: IngestKnowledgeCommand) -> list[Knowledge]:
        return await self._knowledge.ingest(
            agent_id=command.agent_id,
            business_id=command.business_id,
            chunks=self._chunking.split(command.text),
            title=command.title,
            source=command.source,
            metadata=command.metadata,
            replace=command.replace,
        )
