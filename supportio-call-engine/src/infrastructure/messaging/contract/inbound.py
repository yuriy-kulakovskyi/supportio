"""Messages the business service (the portal) sends this service (Phase 3, U-3).

Strict on purpose: an unknown field, type or version is refused rather than
half-understood, so the message ends in the dead-letter queue where a person
sees it. examples/ holds one valid message of each type; the portal checks
its own output against them.
"""

import uuid
from typing import Any

from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    SecretStr,
    ValidationError,
)


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class Envelope(_Strict):
    # The portal's outbox row id: the same message delivered twice keeps it.
    event_id: uuid.UUID
    type: str
    version: int
    occurred_at: AwareDatetime
    payload: dict[str, Any]


class PhoneNumberEntry(_Strict):
    number: str
    provider: str
    provider_sid: str | None
    label: str | None


class AgentUpserted(_Strict):
    external_id: str = Field(min_length=1)
    vapi_assistant_id: str = Field(min_length=1)
    business_id: str
    name: str = Field(min_length=1)
    description: str | None
    system_prompt: str
    greeting: str | None
    voice: str
    language: str
    llm_model: str
    temperature: float
    max_call_duration: int = Field(gt=0)
    is_active: bool
    phone_numbers: list[PhoneNumberEntry]
    # Only on create and rotation. SecretStr keeps it out of reprs and
    # validation errors.
    webhook_secret: SecretStr | None = None
    updated_at: AwareDatetime


class AgentDeleted(_Strict):
    external_id: str = Field(min_length=1)
    # Null for an agent that never went live in Vapi.
    vapi_assistant_id: str | None
    updated_at: AwareDatetime


_INBOUND: dict[tuple[str, int], type[_Strict]] = {
    ("agent.upserted", 1): AgentUpserted,
    ("agent.deleted", 1): AgentDeleted,
}


class UnreadableMessageError(ValueError):
    """A message this service can never apply, however often it is tried.

    Its text names fields and error kinds only, never values: the input can
    hold a webhook secret, and this text is logged.
    """


class UnsupportedMessageError(UnreadableMessageError):
    def __init__(self, message_type: str, version: int) -> None:
        super().__init__(f"Unsupported message: {message_type} v{version}")


def parse_inbound(raw: object) -> tuple[Envelope, AgentUpserted | AgentDeleted]:
    """The envelope and its typed payload.

    Raises UnreadableMessageError for a malformed message, and its subclass
    UnsupportedMessageError for a type or version this service does not know.
    """
    try:
        envelope = Envelope.model_validate(raw)
        model = _INBOUND.get((envelope.type, envelope.version))
        if model is None:
            raise UnsupportedMessageError(envelope.type, envelope.version)
        payload = model.model_validate(envelope.payload)
    except ValidationError as error:
        raise UnreadableMessageError(_describe(error)) from None
    assert isinstance(payload, AgentUpserted | AgentDeleted)
    return envelope, payload


def _describe(error: ValidationError) -> str:
    return "; ".join(
        f"{'.'.join(str(part) for part in issue['loc']) or 'message'}: {issue['type']}"
        for issue in error.errors()
    )
