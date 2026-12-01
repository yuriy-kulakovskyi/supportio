"""Use case: store a finished call so later calls can refer back to it."""

import logging
import uuid
from dataclasses import dataclass
from datetime import datetime

from src.application.services.call_history_service import CallHistoryService
from src.domain.entities.call import Call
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
    def __init__(self, call_history: CallHistoryService) -> None:
        self._call_history = call_history

    async def execute(self, command: RecordCallCommand) -> Call:
        call = await self._call_history.record(
            agent_id=command.agent_id,
            vapi_call_id=command.vapi_call_id,
            caller_number=command.caller_number,
            transcript=command.transcript,
            summary=command.summary,
            started_at=command.started_at,
            ended_at=command.ended_at,
        )
        if not call.is_recallable():
            logger.info(
                "Call %s stored without embedding (no text or no caller id)",
                command.vapi_call_id,
            )
        return call
