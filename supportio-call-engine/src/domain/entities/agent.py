import uuid
from dataclasses import dataclass, field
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
    created_at: datetime | None = None
    updated_at: datetime | None = None

    def deactivate(self) -> None:
        self.is_active = False

    def activate(self) -> None:
        self.is_active = True

    def can_take_calls(self) -> bool:
        return self.is_active and bool(self.system_prompt.strip())
