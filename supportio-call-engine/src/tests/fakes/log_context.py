import uuid
from collections.abc import Iterator
from contextlib import contextmanager

from src.application.ports.log_context import LogContext
from src.domain.value_objects.business import BusinessSlug


class RecordingLogContext(LogContext):
    """Remembers what was bound, so a test can see what the logs would carry."""

    def __init__(self) -> None:
        self.agent_ids: list[uuid.UUID | None] = []
        self.business_ids: list[BusinessSlug | None] = []

    @contextmanager
    def request_scope(self, vapi_call_id: str | None = None) -> Iterator[None]:
        yield

    def bind_agent(self, agent_id: uuid.UUID | None) -> None:
        self.agent_ids.append(agent_id)

    def bind_business(self, business_id: BusinessSlug | None) -> None:
        self.business_ids.append(business_id)
