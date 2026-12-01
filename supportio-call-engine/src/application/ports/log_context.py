import uuid
from abc import ABC, abstractmethod
from collections.abc import Iterator
from contextlib import contextmanager

from src.domain.value_objects.business import BusinessSlug


class LogContext(ABC):
    """Port for tagging log lines with the call they belong to.

    A webhook request fans out into routing, tools, embeddings and the
    database; their log lines are only useful if they can be tied back to
    one call. Callers bind what they learn here, and the adapter makes it
    appear on every line logged for the rest of the request -- so no use case
    has to pass ids around just for the sake of logging.
    """

    @abstractmethod
    @contextmanager
    def request_scope(self, vapi_call_id: str | None = None) -> Iterator[None]:
        """Everything bound inside is forgotten on exit."""

    @abstractmethod
    def bind_agent(self, agent_id: uuid.UUID | None) -> None: ...

    @abstractmethod
    def bind_business(self, business_id: BusinessSlug | None) -> None: ...


class NullLogContext(LogContext):
    """For callers with no request to describe: the CLIs and the tests."""

    @contextmanager
    def request_scope(self, vapi_call_id: str | None = None) -> Iterator[None]:
        yield

    def bind_agent(self, agent_id: uuid.UUID | None) -> None:
        return None

    def bind_business(self, business_id: BusinessSlug | None) -> None:
        return None
