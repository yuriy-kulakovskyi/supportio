"""Caller profiles: learning stable facts about a caller, and reading them back.

Only the caller's name for now. It is read from the transcript, not the
summary: summaries are exactly where names get dropped.
"""

import json
import uuid

from src.application.ports.clock import Clock
from src.application.ports.llm_provider import LLMProvider
from src.domain.entities.caller_profile import CallerProfile
from src.domain.value_objects.phone import E164Number
from src.infrastructure.repositories.caller_profile_repository import (
    CallerProfileRepository,
)

# Callers introduce themselves early; the head of a long call is enough, and
# it keeps the prompt cheap whatever the call's length.
MAX_TRANSCRIPT_CHARS = 8000

NAME_PROMPT = """You read the transcript of a finished customer-support call.
Report the name the CALLER gave for themselves, if they clearly did.

Return ONLY a JSON object of this exact shape:

{"name": "..."}   or   {"name": null}

Rules:
- Only a name the caller stated as their own ("I'm Anna", "this is Petro
  Shevchenko", "мене звати Олена"). Return it as they said it.
- null when they did not clearly give one. Never guess.
- Never the support agent's name, a company name, or anyone else the caller
  mentioned."""


def _parse_name(raw: str) -> str | None:
    """The name in a model reply, or None for anything unusable. Never raises."""
    try:
        payload = json.loads(raw)
    except json.JSONDecodeError:
        return None
    if not isinstance(payload, dict):
        return None
    name = payload.get("name")
    return name.strip() or None if isinstance(name, str) else None


class CallerProfileService:
    def __init__(
        self,
        caller_profile_repository: CallerProfileRepository,
        llm_provider: LLMProvider,
        clock: Clock,
    ) -> None:
        self._repository = caller_profile_repository
        self._llm = llm_provider
        self._clock = clock

    async def get(
        self, agent_id: uuid.UUID, caller_number: E164Number
    ) -> CallerProfile | None:
        return await self._repository.get(agent_id, caller_number)

    async def learn_from_call(
        self, *, agent_id: uuid.UUID, caller_number: E164Number, transcript: str
    ) -> CallerProfile | None:
        """Update the caller's profile from one finished call.

        Returns the profile when it changed, None when the call taught
        nothing new -- in which case nothing is written.
        """
        text = transcript.strip()[:MAX_TRANSCRIPT_CHARS]
        if not text:
            return None

        name = _parse_name(await self._llm.complete_json(NAME_PROMPT, text))
        if name is None:
            return None

        profile = await self._repository.get(agent_id, caller_number)
        if profile is None:
            profile = CallerProfile(
                agent_id=agent_id,
                caller_number=caller_number,
                created_at=self._clock.now(),
            )
        if not profile.learn_name(name):
            return None
        return await self._repository.save(profile)
