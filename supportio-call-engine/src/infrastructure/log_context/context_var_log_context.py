"""`contextvars` adapter for the `LogContext` port.

`contextvars` follow the request wherever it goes -- across awaits, and into
`asyncio.to_thread` -- so a value bound once at the edge is visible to every
log line the request causes, which is what the log formatter reads here.
"""

import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar

from src.application.ports.log_context import LogContext
from src.domain.value_objects.business import BusinessSlug

_vapi_call_id: ContextVar[str | None] = ContextVar("vapi_call_id", default=None)
_agent_id: ContextVar[str | None] = ContextVar("agent_id", default=None)
_business_id: ContextVar[str | None] = ContextVar("business_id", default=None)

# Order is the order the fields appear in a text log line.
_FIELDS: tuple[tuple[str, ContextVar[str | None]], ...] = (
    ("vapi_call_id", _vapi_call_id),
    ("agent_id", _agent_id),
    ("business_id", _business_id),
)

CONTEXT_FIELD_NAMES: tuple[str, ...] = tuple(name for name, _ in _FIELDS)


def current_log_context() -> dict[str, str]:
    """The fields bound right now; unset ones are left out, not None."""
    context = {}
    for name, var in _FIELDS:
        value = var.get()
        if value is not None:
            context[name] = value
    return context


class ContextVarLogContext(LogContext):
    @contextmanager
    def request_scope(self, vapi_call_id: str | None = None) -> Iterator[None]:
        # Every field is set on entry -- the ones not known yet to None -- so
        # resetting on exit also undoes whatever was bound during the
        # request. Nothing one request learns can then show up on the next
        # request's lines, even when both run on the same task.
        tokens = [
            (_vapi_call_id, _vapi_call_id.set(vapi_call_id)),
            (_agent_id, _agent_id.set(None)),
            (_business_id, _business_id.set(None)),
        ]
        try:
            yield
        finally:
            for var, token in reversed(tokens):
                var.reset(token)

    def bind_agent(self, agent_id: uuid.UUID | None) -> None:
        _agent_id.set(str(agent_id) if agent_id is not None else None)

    def bind_business(self, business_id: BusinessSlug | None) -> None:
        _business_id.set(business_id.value if business_id is not None else None)
