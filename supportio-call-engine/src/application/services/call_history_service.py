"""Finished calls: storing them, and recalling a caller's earlier ones."""

import uuid
from datetime import datetime

from src.application.ports.clock import Clock
from src.application.services.embedding_service import EmbeddingService
from src.domain.entities.call import Call, CallMatch
from src.domain.value_objects.phone import E164Number
from src.infrastructure.repositories.call_repository import CallRepository

# Lower than the knowledge-base floor on purpose: results are already
# restricted to this one caller's own history, so there is far less to
# retrieve wrongly. The risk here is missing a real memory, not inventing one.
DEFAULT_MIN_SIMILARITY = 0.75

# Always recalled, whatever the question. "Do you remember me?" is about the
# caller's latest calls, not about whichever summary happens to talk about
# remembering -- similarity alone ranks a failed "I can't recall that" call
# above the one that actually holds the answer.
DEFAULT_RECENT_CALLS = 2


class CallHistoryService:
    def __init__(
        self,
        call_repository: CallRepository,
        embedding_service: EmbeddingService,
        clock: Clock,
    ) -> None:
        self._repository = call_repository
        self._embeddings = embedding_service
        self._clock = clock

    async def get(self, call_id: uuid.UUID) -> Call | None:
        return await self._repository.get(call_id)

    async def record(
        self,
        *,
        agent_id: uuid.UUID,
        vapi_call_id: str,
        caller_number: E164Number | None,
        transcript: str = "",
        summary: str | None = None,
        started_at: datetime | None = None,
        ended_at: datetime | None = None,
    ) -> Call:
        """Store a finished call; a re-delivered report updates the same row.

        Only a recallable call is embedded: an anonymous or empty call is
        stored for the record, but never matched against.
        """
        existing = await self._repository.get_by_vapi_call_id(vapi_call_id)

        call = Call(
            # Keep the same row if Vapi re-delivers the report.
            id=existing.id if existing else uuid.uuid4(),
            agent_id=agent_id,
            vapi_call_id=vapi_call_id,
            caller_number=caller_number,
            transcript=transcript,
            summary=summary,
            started_at=started_at,
            ended_at=ended_at,
            # A re-delivery is the same call, first seen when it was first seen.
            created_at=existing.created_at if existing else self._clock.now(),
        )

        if call.is_recallable():
            embeddings = await self._embeddings.embed_documents([call.memory_text])
            call.embedding = embeddings[0]

        return await self._repository.save(call)

    async def search(
        self,
        agent_id: uuid.UUID,
        caller_number: E164Number,
        query: str,
        *,
        limit: int = 3,
        min_similarity: float = DEFAULT_MIN_SIMILARITY,
    ) -> list[CallMatch]:
        """This caller's earlier calls about `query`, most similar first."""
        query_embedding = await self._embeddings.embed_query(query)
        matches = await self._repository.search_for_caller(
            agent_id, caller_number, query_embedding, limit=limit
        )
        return [m for m in matches if m.similarity >= min_similarity]

    async def recall(
        self,
        agent_id: uuid.UUID,
        caller_number: E164Number,
        query: str,
        *,
        limit: int = 3,
        recent: int = DEFAULT_RECENT_CALLS,
        min_similarity: float = DEFAULT_MIN_SIMILARITY,
    ) -> list[Call]:
        """This caller's latest calls plus the ones about `query`, newest first.

        Each call appears once. Calls with nothing worth remembering are left
        out; a blank `query` returns the latest calls alone.
        """
        latest = await self._repository.list_recent_for_caller(
            agent_id, caller_number, limit=recent
        )
        related = (
            [
                match.call
                for match in await self.search(
                    agent_id,
                    caller_number,
                    query,
                    limit=limit,
                    min_similarity=min_similarity,
                )
            ]
            if query.strip()
            else []
        )

        unique = {call.id: call for call in [*latest, *related] if call.memory_text}
        return sorted(
            unique.values(),
            key=lambda call: call.ended_at or call.created_at,
            reverse=True,
        )
