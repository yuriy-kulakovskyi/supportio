"""Lookup of the events the worker knows how to send."""

from collections.abc import Iterable

from src.application.events.base import EventBuilder
from src.domain.entities.outbox_message import KIND_EVENT
from src.domain.errors.outbox import UnknownMessageTypeError


class EventBuilderRegistry:
    def __init__(self, builders: Iterable[EventBuilder]) -> None:
        self._builders = {builder.type: builder for builder in builders}

    def get(self, event_type: str) -> EventBuilder:
        try:
            return self._builders[event_type]
        except KeyError:
            raise UnknownMessageTypeError(KIND_EVENT, event_type) from None

    @property
    def types(self) -> frozenset[str]:
        return frozenset(self._builders)
