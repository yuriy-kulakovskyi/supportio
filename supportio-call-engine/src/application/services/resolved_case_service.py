"""Resolved cases ("bottlenecks"): learning them from calls, listing and
finding them.

There is deliberately no heuristic fallback for extraction: a wrongly
extracted "resolved case" would be spoken to a future caller as a known fix,
which is worse than having nothing to say.
"""

import json
import uuid
from dataclasses import dataclass, field
from datetime import datetime

from src.application.ports.clock import Clock
from src.application.ports.llm_provider import LLMProvider
from src.application.services.embedding_service import EmbeddingService
from src.domain.entities.bottleneck import Bottleneck, BottleneckMatch
from src.domain.value_objects.business import BusinessSlug
from src.infrastructure.repositories.bottleneck_repository import BottleneckRepository

# One call rarely resolves more than a handful of distinct problems, and
# every extra row is one more thing a later search can match wrongly.
MAX_CASES = 3
MAX_FIELD_CHARS = 2000

# Business-wide, so a false positive means telling a caller about an
# unrelated problem -- the knowledge-base risk, not the narrow caller-scoped
# one that justifies the 0.75 floor in call history. The blast radius is
# every agent of the business, which only strengthens the case for this
# floor. Set accordingly; re-measure with `python -m src.cli.calibrate`
# against real content.
DEFAULT_MIN_SIMILARITY = 0.80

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

# Why a model reply was discarded, phrased to follow "returned".
REJECTED_NON_JSON = "non-JSON"
REJECTED_NON_OBJECT = "a non-object"
REJECTED_NO_CASES = "no 'cases' list"


@dataclass(frozen=True, slots=True)
class ExtractionOutcome:
    """What one extraction stored, and why the reply was unusable if it was.

    A bad reply is not an error -- nothing is stored and nothing raises -- but
    the caller still wants to know, so the reason travels back here.
    """

    learned: list[Bottleneck] = field(default_factory=list)
    rejected_reply: str | None = None


def _parse(raw: str) -> tuple[list[tuple[str, str]], str | None]:
    """The usable cases in a model reply, and why there are none if the reply
    itself was unusable. Never raises."""
    try:
        payload = json.loads(raw)
    except json.JSONDecodeError:
        return [], REJECTED_NON_JSON

    if not isinstance(payload, dict):
        return [], REJECTED_NON_OBJECT

    cases = payload.get("cases")
    if not isinstance(cases, list):
        return [], REJECTED_NO_CASES

    parsed: list[tuple[str, str]] = []
    for case in cases:
        if not isinstance(case, dict):
            continue
        problem = str(case.get("problem") or "").strip()
        resolution = str(case.get("resolution") or "").strip()
        if not problem or not resolution:
            continue
        parsed.append((problem[:MAX_FIELD_CHARS], resolution[:MAX_FIELD_CHARS]))

    return parsed[:MAX_CASES], None


class ResolvedCaseService:
    def __init__(
        self,
        bottleneck_repository: BottleneckRepository,
        embedding_service: EmbeddingService,
        llm_provider: LLMProvider,
        clock: Clock,
    ) -> None:
        self._repository = bottleneck_repository
        self._embeddings = embedding_service
        self._llm = llm_provider
        self._clock = clock

    async def extract(
        self,
        *,
        agent_id: uuid.UUID,
        call_id: uuid.UUID,
        transcript: str,
        summary: str | None = None,
        occurred_at: datetime | None = None,
        business_id: BusinessSlug | None = None,
    ) -> ExtractionOutcome:
        """Learn what one finished call resolved, replacing what it taught before.

        `business_id` None is written as NULL and the rows are still kept: a
        call that resolved something must be remembered even when the
        business is unknown. It then falls into the agent-only half of the
        retrieval scope.
        """
        text = (summary or transcript).strip()
        if not text:
            return ExtractionOutcome()

        raw = await self._llm.complete_json(EXTRACTION_PROMPT, text)
        cases, rejected = _parse(raw)
        if not cases:
            return ExtractionOutcome(rejected_reply=rejected)

        # Embed first, so every entity is complete the moment it exists: the
        # vector comes from the same composition the entity exposes as
        # `memory_text`, which stays the single definition of what a later
        # search is matching against.
        embeddings = await self._embeddings.embed_documents(
            [Bottleneck.compose_memory_text(p, r) for p, r in cases]
        )
        now = self._clock.now()
        entities = [
            Bottleneck(
                agent_id=agent_id,
                business_id=business_id,
                problem=problem,
                resolution=resolution,
                embedding=embedding,
                call_id=call_id,
                occurred_at=occurred_at,
                created_at=now,
            )
            for (problem, resolution), embedding in zip(cases, embeddings, strict=True)
        ]

        # Vapi re-delivers reports; replacing is what makes a second delivery
        # idempotent rather than duplicating -- or, without the atomicity
        # `replace_for_call` provides, destructive.
        learned = await self._repository.replace_for_call(call_id, entities)
        return ExtractionOutcome(learned=learned)

    async def list_for_agent(
        self, agent_id: uuid.UUID, *, limit: int = 50, offset: int = 0
    ) -> list[Bottleneck]:
        return await self._repository.list_for_agent(
            agent_id, limit=limit, offset=offset
        )

    async def list_for_business(
        self,
        *,
        business_id: BusinessSlug | None,
        agent_id: uuid.UUID,
        limit: int = 50,
        offset: int = 0,
    ) -> list[Bottleneck]:
        """Exactly the rows a live call of this agent would retrieve."""
        return await self._repository.list_for_business(
            business_id=business_id, agent_id=agent_id, limit=limit, offset=offset
        )

    async def list_for_call(self, call_id: uuid.UUID) -> list[Bottleneck]:
        return await self._repository.list_for_call(call_id)

    async def delete(self, bottleneck_id: uuid.UUID, business_id: BusinessSlug) -> bool:
        """Forget one case of that business; False when it had none by that id."""
        return await self._repository.delete(bottleneck_id, business_id)

    async def search(
        self,
        *,
        business_id: BusinessSlug | None,
        agent_id: uuid.UUID,
        query: str,
        limit: int = 3,
        min_similarity: float = DEFAULT_MIN_SIMILARITY,
    ) -> list[BottleneckMatch]:
        """Cases like `query` within the business scope, most similar first."""
        query_embedding = await self._embeddings.embed_query(query)
        matches = await self._repository.search(
            business_id=business_id,
            agent_id=agent_id,
            query_embedding=query_embedding,
            limit=limit,
        )
        return [m for m in matches if m.similarity >= min_similarity]
