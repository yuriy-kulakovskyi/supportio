"""Use case: recall what this caller discussed on previous calls."""

import uuid
from dataclasses import dataclass

from src.application.services.embedding_service import EmbeddingService
from src.domain.entities.call import CallMatch
from src.domain.repositories.call_repository import CallRepository
from src.domain.value_objects.phone import E164Number

# Lower than the knowledge-base floor on purpose: results are already
# restricted to this one caller's own history, so there is far less to
# retrieve wrongly. The risk here is missing a real memory, not inventing one.
DEFAULT_MIN_SIMILARITY = 0.75


@dataclass(frozen=True, slots=True)
class SearchCallHistoryQuery:
    agent_id: uuid.UUID
    caller_number: E164Number
    query: str
    limit: int = 3
    min_similarity: float = DEFAULT_MIN_SIMILARITY


class SearchCallHistoryUseCase:
    def __init__(
        self,
        call_repository: CallRepository,
        embedding_service: EmbeddingService,
    ) -> None:
        self._repository = call_repository
        self._embeddings = embedding_service

    async def execute(self, query: SearchCallHistoryQuery) -> list[CallMatch]:
        query_embedding = await self._embeddings.embed_query(query.query)
        matches = await self._repository.search_for_caller(
            query.agent_id,
            query.caller_number,
            query_embedding,
            limit=query.limit,
        )
        return [m for m in matches if m.similarity >= query.min_similarity]
