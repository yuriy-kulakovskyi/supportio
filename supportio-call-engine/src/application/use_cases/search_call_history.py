"""Use case: recall what this caller discussed on previous calls."""

import uuid
from dataclasses import dataclass

from src.application.services.call_history_service import (
    DEFAULT_MIN_SIMILARITY,
    CallHistoryService,
)
from src.domain.entities.call import CallMatch
from src.domain.value_objects.phone import E164Number

__all__ = [
    "DEFAULT_MIN_SIMILARITY",
    "SearchCallHistoryQuery",
    "SearchCallHistoryUseCase",
]


@dataclass(frozen=True, slots=True)
class SearchCallHistoryQuery:
    agent_id: uuid.UUID
    caller_number: E164Number
    query: str
    limit: int = 3
    min_similarity: float = DEFAULT_MIN_SIMILARITY


class SearchCallHistoryUseCase:
    def __init__(self, call_history: CallHistoryService) -> None:
        self._call_history = call_history

    async def execute(self, query: SearchCallHistoryQuery) -> list[CallMatch]:
        return await self._call_history.search(
            query.agent_id,
            query.caller_number,
            query.query,
            limit=query.limit,
            min_similarity=query.min_similarity,
        )
