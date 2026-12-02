"""Contract for a tool the voice agent may call during a conversation."""

import uuid
from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Any

from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.phone import E164Number


@dataclass(frozen=True, slots=True)
class ToolContext:
    """Who is asking, and on whose behalf: resolved before any tool runs."""

    agent_id: uuid.UUID

    # The business whose knowledge and resolved cases this call may draw on;
    # None when the agent has no business, which narrows retrieval to the
    # agent's own.
    business_id: BusinessSlug | None = None

    # The number the caller rang in FROM; None when it was withheld.
    caller_number: E164Number | None = None


@dataclass(frozen=True, slots=True)
class ToolResult:
    """A tool's answer, as the single line Vapi will speak."""

    text: str
    matched: bool = True


class Tool(ABC):
    @property
    @abstractmethod
    def name(self) -> str: ...

    @property
    @abstractmethod
    def definition(self) -> dict[str, Any]:
        """The JSON schema to register with Vapi."""

    @abstractmethod
    async def execute(
        self, context: ToolContext, arguments: dict[str, Any]
    ) -> ToolResult: ...
