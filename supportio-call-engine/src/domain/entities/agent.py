import uuid
from dataclasses import dataclass, field, replace
from datetime import datetime, timedelta

from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.webhook_secret import hash_secret, secret_matches

# How long the secret being replaced keeps working: long enough for the
# business service to finish pointing the assistant at the new one, so no
# call fails in between.
DEFAULT_SECRET_GRACE = timedelta(hours=1)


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

    # The business service's own id for this agent. Assigned there, never
    # generated here.
    external_id: str | None = None
    # `updated_at` of the last change applied from the business service, so
    # an older message arriving late can be told apart and dropped.
    source_updated_at: datetime | None = None

    # SHA-256 hex digests only: the raw secret is never kept.
    webhook_secret_hash: str | None = None
    previous_webhook_secret_hash: str | None = None
    previous_secret_valid_until: datetime | None = None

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
        external_id: str | None = None,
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
            external_id=external_id if external_id is not None else self.external_id,
        )

    def accepts_webhook_secret(self, raw: str, now: datetime) -> bool:
        """True for the current secret, or the previous one while it is in grace.

        An agent that has no secret accepts nothing.
        """
        if secret_matches(raw, self.webhook_secret_hash):
            return True
        return (
            self.previous_secret_valid_until is not None
            and now < self.previous_secret_valid_until
            and secret_matches(raw, self.previous_webhook_secret_hash)
        )

    def rotate_webhook_secret(
        self, raw: str, now: datetime, grace: timedelta = DEFAULT_SECRET_GRACE
    ) -> None:
        """Make `raw` the secret, keeping the old one valid for `grace`.

        The first secret is simply set: there is nothing to keep in grace.
        Re-sending the current secret changes nothing, so re-running a
        registration never cuts the previous secret's grace short.
        """
        if not raw:
            raise ValueError("a webhook secret cannot be empty")
        if secret_matches(raw, self.webhook_secret_hash):
            return
        if self.webhook_secret_hash is not None:
            self.previous_webhook_secret_hash = self.webhook_secret_hash
            self.previous_secret_valid_until = now + grace
        self.webhook_secret_hash = hash_secret(raw)

    def deactivate(self) -> None:
        self.is_active = False

    def activate(self) -> None:
        self.is_active = True

    def can_take_calls(self) -> bool:
        return self.is_active and bool(self.system_prompt.strip())
