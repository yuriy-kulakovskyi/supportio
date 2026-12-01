import asyncio
import uuid
from typing import Any

import pytest
from prometheus_client import CollectorRegistry

from src.application.tools.base import Tool, ToolContext, ToolResult
from src.infrastructure.metered import MeteredEmbeddingProvider, MeteredTool
from src.infrastructure.metrics import Metrics
from src.tests.fakes import FAKE_MODEL, FakeEmbeddingProvider

TOOL = "search_knowledge_base"
CONTEXT = ToolContext(agent_id=uuid.uuid4())


class ScriptedTool(Tool):
    """Matches, misses, fails or hangs, as told."""

    def __init__(self, behaviour: str) -> None:
        self._behaviour = behaviour

    @property
    def name(self) -> str:
        return TOOL

    @property
    def definition(self) -> dict[str, Any]:
        return {"type": "function", "function": {"name": TOOL}}

    async def execute(
        self, context: ToolContext, arguments: dict[str, Any]
    ) -> ToolResult:
        if self._behaviour == "fail":
            raise RuntimeError("database exploded")
        if self._behaviour == "hang":
            await asyncio.sleep(10)
        return ToolResult("answer", matched=self._behaviour == "hit")


@pytest.fixture
def metrics() -> Metrics:
    return Metrics(CollectorRegistry())


def count(metrics: Metrics, outcome: str) -> float:
    value = metrics.registry.get_sample_value(
        "tool_calls_total", {"tool": TOOL, "outcome": outcome}
    )
    return value or 0.0


def timings(metrics: Metrics) -> float:
    value = metrics.registry.get_sample_value(
        "tool_call_duration_seconds_count", {"tool": TOOL}
    )
    return value or 0.0


async def test_a_match_is_a_hit(metrics: Metrics):
    result = await MeteredTool(ScriptedTool("hit"), metrics).execute(CONTEXT, {})

    assert result == ToolResult("answer", matched=True)
    assert count(metrics, "hit") == 1
    assert count(metrics, "miss") == 0
    assert timings(metrics) == 1


async def test_no_match_is_a_miss(metrics: Metrics):
    await MeteredTool(ScriptedTool("miss"), metrics).execute(CONTEXT, {})

    assert count(metrics, "miss") == 1
    assert count(metrics, "hit") == 0


async def test_an_exception_is_an_error_and_still_raised(metrics: Metrics):
    with pytest.raises(RuntimeError, match="database exploded"):
        await MeteredTool(ScriptedTool("fail"), metrics).execute(CONTEXT, {})

    assert count(metrics, "error") == 1
    assert timings(metrics) == 1


async def test_a_time_limit_firing_is_a_timeout_and_the_cancel_propagates(
    metrics: Metrics,
):
    tool = MeteredTool(ScriptedTool("hang"), metrics)

    with pytest.raises(TimeoutError):
        await asyncio.wait_for(tool.execute(CONTEXT, {}), timeout=0.01)

    assert count(metrics, "timeout") == 1
    assert count(metrics, "error") == 0
    assert timings(metrics) == 1


def test_the_wrapper_is_the_tool_to_the_registry():
    inner = ScriptedTool("hit")
    tool = MeteredTool(inner, Metrics(CollectorRegistry()))

    assert tool.name == inner.name
    assert tool.definition == inner.definition


async def test_metered_embeddings_time_each_kind_and_pass_the_rest_through(
    metrics: Metrics,
):
    inner = FakeEmbeddingProvider(ready=False)
    provider = MeteredEmbeddingProvider(inner, metrics)

    assert provider.is_ready is False
    await provider.warmup()
    assert provider.is_ready is True
    assert (provider.model, provider.dimensions) == (FAKE_MODEL, inner.dimensions)

    await provider.embed_query("how long is a refund")
    await provider.embed_documents(["a", "b"])

    for kind in ("query", "documents"):
        assert (
            metrics.registry.get_sample_value(
                "embedding_duration_seconds_count", {"kind": kind}
            )
            == 1
        )
