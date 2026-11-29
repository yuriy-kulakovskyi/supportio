"""Lookup of the tools exposed to the voice agent."""

from collections.abc import Iterable
from typing import Any

from src.application.tools.base import Tool


class UnknownToolError(LookupError):
    def __init__(self, name: str) -> None:
        super().__init__(f"Unknown function: {name}")
        self.name = name


class ToolRegistry:
    def __init__(self, tools: Iterable[Tool]) -> None:
        self._tools = {tool.name: tool for tool in tools}

    def get(self, name: str) -> Tool:
        try:
            return self._tools[name]
        except KeyError:
            raise UnknownToolError(name) from None

    def definitions(self) -> list[dict[str, Any]]:
        """Schemas to register with Vapi."""
        return [tool.definition for tool in self._tools.values()]
