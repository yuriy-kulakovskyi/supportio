import uuid
from dataclasses import dataclass, field, replace
from datetime import datetime

from src.domain.value_objects.business import BusinessSlug


@dataclass(slots=True)
class Agent:
    """A voice agent: its persona, model settings and call limits."""

    name: str
    system_prompt: str = ""
    description: str | None = None

    # id of the assistant this row mirrors in Vapi
    vapi_assistant_id: str | None = None
    # The business it belongs to; owned by another service, never validated here.
    business_id: BusinessSlug | None = None
    greeting: str | None = None

    llm_model: str = "llama-3.3-70b-versatile"
    temperature: float = 0.7
    voice: str | None = None
    language: str = "en"

    max_call_duration: int = 600
    is_active: bool = True

    id: uuid.UUID = field(default_factory=uuid.uuid4)
    # Set by the service that creates the entity, from its Clock; never
    # defaulted here or by the database, so the caller decides the moment.
    created_at: datetime = field(kw_only=True)
    updated_at: datetime | None = None

    def reregistered(
        self,
        *,
        name: str,
        system_prompt: str | None,
        business_id: BusinessSlug | None,
    ) -> Agent:
        """This agent with a re-run registration applied; the rest is kept.

        Everything outside the registration (model, voice, greeting, limits,
        is_active, created_at) stays as it is: `save()` merges the whole row,
        so starting from a fresh `Agent` would silently reset them.
        """
        return replace(
            self,
            name=name,
            # Omitting either value must never unset it: registration is
            # re-run routinely, and a lost business would silently un-share
            # the agent's whole case base.
            system_prompt=system_prompt
            if system_prompt is not None
            else self.system_prompt,
            business_id=business_id if business_id is not None else self.business_id,
        )

    def deactivate(self) -> None:
        self.is_active = False

    def activate(self) -> None:
        self.is_active = True

    def can_take_calls(self) -> bool:
        return self.is_active and bool(self.system_prompt.strip())
