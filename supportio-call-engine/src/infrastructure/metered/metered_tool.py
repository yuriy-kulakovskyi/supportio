"""A `Tool` decorator that counts outcomes and times every run.

The composition root wraps each real tool in one, so the measuring lives
here and the use cases stay free of Prometheus.
"""

import asyncio
import time
from typing import Any

from src.application.tools.base import Tool, ToolContext, ToolResult
from src.infrastructure.metrics.metrics import (
    METRICS,
    OUTCOME_ERROR,
    OUTCOME_HIT,
    OUTCOME_MISS,
    OUTCOME_TIMEOUT,
    Metrics,
)


class MeteredTool(Tool):
    def __init__(self, inner: Tool, metrics: Metrics = METRICS) -> None:
        self._inner = inner
        self._metrics = metrics

    @property
    def name(self) -> str:
        return self._inner.name

    @property
    def definition(self) -> dict[str, Any]:
        return self._inner.definition

    async def execute(
        self, context: ToolContext, arguments: dict[str, Any]
    ) -> ToolResult:
        # The label is the registered tool name, never anything the caller
        # sent, so it cannot grow beyond the tools we ship.
        tool = self._inner.name
        started = time.perf_counter()
        try:
            result = await self._inner.execute(context, arguments)
        except asyncio.CancelledError:
            # What a time limit around this call looks like from the inside.
            # A client hanging up mid-call ends the same way, and is just as
            # much a call the caller never got an answer to.
            self._record(tool, OUTCOME_TIMEOUT, started)
            raise
        except Exception:
            self._record(tool, OUTCOME_ERROR, started)
            raise
        self._record(tool, OUTCOME_HIT if result.matched else OUTCOME_MISS, started)
        return result

    def _record(self, tool: str, outcome: str, started: float) -> None:
        self._metrics.tool_call_duration.labels(tool=tool).observe(
            time.perf_counter() - started
        )
        self._metrics.tool_calls.labels(tool=tool, outcome=outcome).inc()
