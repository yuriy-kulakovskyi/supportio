"""Use case: turn raw text chunks into Knowledge entities and store them."""

import uuid
from dataclasses import dataclass, field
from typing import Any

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
    chunks: list[str]
    title: str | None = None
    source: str | None = None
    metadata: dict[str, Any] = field(default_factory=dict)
    # Replace what the same owner had (the business's knowledge, or the
    # agent's own without a business) rather than append to it.
    replace: bool = False


class IngestKnowledgeUseCase:
    def __init__(self, knowledge: KnowledgeService) -> None:
        self._knowledge = knowledge

    async def execute(self, command: IngestKnowledgeCommand) -> list[Knowledge]:
        return await self._knowledge.ingest(
            agent_id=command.agent_id,
            business_id=command.business_id,
            chunks=command.chunks,
            title=command.title,
            source=command.source,
            metadata=command.metadata,
            replace=command.replace,
        )
