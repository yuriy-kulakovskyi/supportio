"""Use case: turn raw text chunks into Knowledge entities and store them."""

import uuid
from dataclasses import dataclass, field
from typing import Any

from src.application.services.knowledge_service import KnowledgeService
from src.domain.entities.knowledge import Knowledge


@dataclass(frozen=True, slots=True)
class IngestKnowledgeCommand:
    agent_id: uuid.UUID
    chunks: list[str]
    title: str | None = None
    source: str | None = None
    metadata: dict[str, Any] = field(default_factory=dict)
    # Clear the agent's existing knowledge first, in the same transaction, so
    # a re-import replaces rather than appends.
    replace: bool = False


class IngestKnowledgeUseCase:
    def __init__(self, knowledge: KnowledgeService) -> None:
        self._knowledge = knowledge

    async def execute(self, command: IngestKnowledgeCommand) -> list[Knowledge]:
        if command.replace:
            await self._knowledge.delete_for_agent(command.agent_id)
        return await self._knowledge.ingest(
            command.agent_id,
            command.chunks,
            title=command.title,
            source=command.source,
            metadata=command.metadata,
        )
