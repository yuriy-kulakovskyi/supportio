"""Use case: store a finished call so later calls can refer back to it."""

import logging
import uuid
from dataclasses import dataclass
from datetime import datetime

from src.application.services.embedding_service import EmbeddingService
from src.domain.entities.call import Call
from src.domain.repositories.call_repository import CallRepository
from src.domain.value_objects.phone import E164Number

logger = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class RecordCallCommand:
    agent_id: uuid.UUID
    vapi_call_id: str
    caller_number: E164Number | None
    transcript: str = ""
    summary: str | None = None
    started_at: datetime | None = None
    ended_at: datetime | None = None


class RecordCallUseCase:
    def __init__(
        self,
        call_repository: CallRepository,
        embedding_service: EmbeddingService,
    ) -> None:
        self._repository = call_repository
        self._embeddings = embedding_service

    async def execute(self, command: RecordCallCommand) -> Call:
        existing = await self._repository.get_by_vapi_call_id(command.vapi_call_id)

        call = Call(
            # Keep the same row if Vapi re-delivers the report.
            id=existing.id if existing else uuid.uuid4(),
            agent_id=command.agent_id,
            vapi_call_id=command.vapi_call_id,
            caller_number=command.caller_number,
            transcript=command.transcript,
            summary=command.summary,
            started_at=command.started_at,
            ended_at=command.ended_at,
        )

        # Only embed what is worth recalling: an anonymous or empty call is
        # stored for the record, but never matched against.
        if call.is_recallable():
            embeddings = await self._embeddings.embed_documents([call.memory_text])
            call.embedding = embeddings[0]
        else:
            logger.info(
                "Call %s stored without embedding (no text or no caller id)",
                command.vapi_call_id,
            )

        return await self._repository.save(call)
