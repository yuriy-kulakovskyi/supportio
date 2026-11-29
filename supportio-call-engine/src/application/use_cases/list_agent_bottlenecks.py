"""Use case: list what an agent has learned to resolve.

Thin by design: it is the operator-facing listing, and it keeps the
controller and the CLI away from the repository.
"""

import uuid
from dataclasses import dataclass

from src.domain.entities.bottleneck import Bottleneck
from src.domain.repositories.bottleneck_repository import BottleneckRepository


@dataclass(frozen=True, slots=True)
class ListAgentBottlenecksQuery:
    agent_id: uuid.UUID
    limit: int = 50
    offset: int = 0


class ListAgentBottlenecksUseCase:
    def __init__(self, bottleneck_repository: BottleneckRepository) -> None:
        self._repository = bottleneck_repository

    async def execute(self, query: ListAgentBottlenecksQuery) -> list[Bottleneck]:
        return await self._repository.list_for_agent(
            query.agent_id,
            limit=query.limit,
            offset=query.offset,
        )
