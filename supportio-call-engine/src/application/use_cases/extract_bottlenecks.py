"""Use case: learn from a finished call what this agent managed to resolve.

Runs once per end-of-call report. There is deliberately no heuristic
fallback: a wrongly extracted "resolved case" would be spoken to a future
caller as a known fix, which is worse than having nothing to say.
"""

import json
import logging
import uuid
from dataclasses import dataclass
from datetime import datetime

from src.application.ports.llm_provider import LLMProvider
from src.application.services.embedding_service import EmbeddingService
from src.domain.entities.bottleneck import Bottleneck
from src.domain.repositories.bottleneck_repository import BottleneckRepository
from src.domain.value_objects.business import BusinessSlug

logger = logging.getLogger(__name__)

# One call rarely resolves more than a handful of distinct problems, and
# every extra row is one more thing a later search can match wrongly.
MAX_CASES = 3
MAX_FIELD_CHARS = 2000

EXTRACTION_PROMPT = """You read a finished customer-support call and record
what the support agent actually RESOLVED during it, so the same problem can
be solved faster next time.

Return ONLY a JSON object of this exact shape:

{"cases": [{"problem": "...", "resolution": "..."}]}

Rules:
- One entry per distinct problem the agent genuinely resolved on this call.
- Return {"cases": []} when nothing was resolved: information-only calls,
  small talk, complaints with no fix, and unresolved escalations all count as
  nothing resolved.
- At most 3 entries. If more were resolved, keep the most useful ones.
- "problem" must be phrased generally enough that a DIFFERENT caller with the
  same issue would match it. Do not tie it to this one caller.
- "resolution" must be concrete and limited to what was actually said on the
  call. Invent nothing, assume nothing, add no advice of your own.
- Include NO personal identifiers of any kind: no names, phone numbers,
  addresses, emails, account or order numbers. This text will be read out to
  other callers.
- Write both fields in the language the call was conducted in."""


@dataclass(frozen=True, slots=True)
class ExtractBottlenecksCommand:
    agent_id: uuid.UUID
    call_id: uuid.UUID
    transcript: str
    summary: str | None = None
    occurred_at: datetime | None = None
    # None is written as NULL and the row is still kept: a call that resolved
    # something must be remembered even when the business is unknown. It then
    # falls into the agent-only half of the retrieval scope.
    business_id: BusinessSlug | None = None


class ExtractBottlenecksUseCase:
    def __init__(
        self,
        bottleneck_repository: BottleneckRepository,
        embedding_service: EmbeddingService,
        llm_provider: LLMProvider,
    ) -> None:
        self._repository = bottleneck_repository
        self._embeddings = embedding_service
        self._llm = llm_provider

    async def execute(self, command: ExtractBottlenecksCommand) -> list[Bottleneck]:
        text = (command.summary or command.transcript).strip()
        if not text:
            return []

        raw = await self._llm.complete_json(EXTRACTION_PROMPT, text)
        cases = self._parse(raw, command.call_id)
        if not cases:
            return []

        # Embed first, so every entity is complete the moment it exists: the
        # vector comes from the same composition the entity exposes as
        # `memory_text`, which stays the single definition of what a later
        # search is matching against.
        embeddings = await self._embeddings.embed_documents(
            [Bottleneck.compose_memory_text(p, r) for p, r in cases]
        )
        entities = [
            Bottleneck(
                agent_id=command.agent_id,
                business_id=command.business_id,
                problem=problem,
                resolution=resolution,
                embedding=embedding,
                call_id=command.call_id,
                occurred_at=command.occurred_at,
            )
            for (problem, resolution), embedding in zip(
                cases, embeddings, strict=True
            )
        ]

        # Vapi re-delivers reports; replacing is what makes a second delivery
        # idempotent rather than duplicating -- or, without the atomicity
        # `replace_for_call` provides, destructive.
        return await self._repository.replace_for_call(command.call_id, entities)

    # --- internals ---------------------------------------------------------

    def _parse(self, raw: str, call_id: uuid.UUID) -> list[tuple[str, str]]:
        """The model's reply, or nothing. Never raises: a bad reply is not an error."""
        try:
            payload = json.loads(raw)
        except json.JSONDecodeError:
            logger.warning("Extraction for call %s returned non-JSON", call_id)
            return []

        if not isinstance(payload, dict):
            logger.warning("Extraction for call %s returned a non-object", call_id)
            return []

        cases = payload.get("cases")
        if not isinstance(cases, list):
            logger.warning("Extraction for call %s returned no 'cases' list", call_id)
            return []

        parsed: list[tuple[str, str]] = []
        for case in cases:
            if not isinstance(case, dict):
                continue
            problem = str(case.get("problem") or "").strip()
            resolution = str(case.get("resolution") or "").strip()
            if not problem or not resolution:
                continue
            parsed.append(
                (problem[:MAX_FIELD_CHARS], resolution[:MAX_FIELD_CHARS])
            )

        return parsed[:MAX_CASES]
