"""Webhook-shaped requests through the real controller and wiring.

Only the storage and the model are faked: the routing, the use cases and
the metered tools are the ones `dependencies.py` builds, so what is checked
here is what production records.
"""

import logging
import re
import uuid

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from src.application.services.embedding_service import EmbeddingService
from src.application.tools.search_knowledge_tool import TOOL_NAME as KNOWLEDGE_TOOL
from src.controllers import vapi_router
from src.domain.entities.agent import Agent
from src.domain.entities.outbox_message import (
    EVENT_CALL_RECORDED,
    JOB_EXTRACT_BOTTLENECKS,
    JOB_LEARN_CALLER_PROFILE,
)
from src.domain.entities.phone_number import PhoneNumber
from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.phone import E164Number
from src.infrastructure import dependencies
from src.infrastructure.configs.logging_config import LogContextFilter
from src.infrastructure.log_context import current_log_context
from src.infrastructure.metered import MeteredEmbeddingProvider
from src.infrastructure.metrics import METRICS
from src.tests.fakes import (
    FakeAgentRepository,
    FakeBottleneckRepository,
    FakeCallerProfileRepository,
    FakeCallRepository,
    FakeEmbeddingProvider,
    FakeKnowledgeRepository,
    FakeLLMProvider,
    FakeOutboxRepository,
    FakePhoneNumberRepository,
)
from src.tests.fakes.clock import NOW
from src.tests.fakes.transactions import FakeTransactions

DIALLED = "+380671234567"
CALLER = "+380509998877"
VAPI_CALL_ID = str(uuid.uuid4())
ASSISTANT_ID = "asst-1"
SECRET = "s3cret-for-tests"

# Family names, as `collect()` reports them: counters without `_total`.
OUR_METRICS = {
    "vapi_webhook_requests",
    "vapi_webhook_duration_seconds",
    "tool_calls",
    "tool_call_duration_seconds",
    "embedding_duration_seconds",
}
KNOWN_OUTCOMES = {"hit", "miss", "error", "timeout"}
# The label values a dashboard needs never look like either of these; ids,
# phone numbers and call ids always do.
LONG_DIGIT_RUN = re.compile(r"\d{6,}")
UUID = re.compile(
    r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", re.IGNORECASE
)


@pytest.fixture
def agent() -> Agent:
    agent = Agent(
        created_at=NOW,
        name="Bot",
        business_id=BusinessSlug("acme"),
        vapi_assistant_id=ASSISTANT_ID,
    )
    agent.rotate_webhook_secret(SECRET, NOW)
    return agent


@pytest.fixture
def outbox() -> FakeOutboxRepository:
    return FakeOutboxRepository()


@pytest.fixture
def llm() -> FakeLLMProvider:
    # No replies queued: any LLM call on the webhook path fails the test.
    return FakeLLMProvider([])


@pytest.fixture
def app(agent: Agent, outbox: FakeOutboxRepository, llm: FakeLLMProvider) -> FastAPI:
    agents = FakeAgentRepository([agent])
    numbers = FakePhoneNumberRepository(
        [PhoneNumber(created_at=NOW, number=E164Number(DIALLED), agent_id=agent.id)]
    )
    embeddings = EmbeddingService(MeteredEmbeddingProvider(FakeEmbeddingProvider()))

    app = FastAPI()
    app.include_router(vapi_router)
    app.dependency_overrides.update(
        {
            dependencies.get_agent_repository: lambda: agents,
            dependencies.get_phone_number_repository: lambda: numbers,
            # Lambdas, not the classes: FastAPI would read a class's
            # constructor arguments as request parameters.
            dependencies.get_knowledge_repository: lambda: FakeKnowledgeRepository(),
            dependencies.get_call_repository: lambda: FakeCallRepository(),
            dependencies.get_bottleneck_repository: lambda: FakeBottleneckRepository(),
            dependencies.get_caller_profile_repository: (
                lambda: FakeCallerProfileRepository()
            ),
            dependencies.get_outbox_repository: lambda: outbox,
            dependencies.get_transactions: lambda: FakeTransactions(),
            dependencies.get_embedding_service: lambda: embeddings,
            dependencies.get_llm_provider: lambda: llm,
        }
    )
    return app


def call_payload(event: str, **extra) -> dict:
    return {
        "message": {
            "type": event,
            "call": {
                "id": VAPI_CALL_ID,
                "assistantId": ASSISTANT_ID,
                "phoneNumber": {"number": DIALLED},
                "customer": {"number": CALLER},
            },
            **extra,
        }
    }


async def post(app: FastAPI, payload: dict) -> dict:
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as client:
        response = await client.post(
            "/vapi/webhook", json=payload, headers={"X-Vapi-Secret": SECRET}
        )
    assert response.status_code == 200
    return response.json()


async def test_no_metric_label_can_carry_an_id_or_a_phone_number(app: FastAPI):
    tool_calls = call_payload(
        "tool-calls",
        toolCalls=[
            {
                "id": f"call_{uuid.uuid4()}",
                "function": {
                    "name": KNOWLEDGE_TOOL,
                    "arguments": {"query": "refund for order 123456789"},
                },
            }
        ],
    )
    await post(app, tool_calls)
    await post(app, call_payload("end-of-call-report", transcript="hi, it's me"))
    # A type Vapi might invent, made of exactly what must not leak.
    await post(app, call_payload(f"event-{uuid.uuid4()}-{DIALLED}"))

    label_values = {
        value
        for metric in METRICS.registry.collect()
        if metric.name in OUR_METRICS
        for sample in metric.samples
        for value in sample.labels.values()
    }

    # Proof the requests were actually measured, so the loop below is not
    # vacuously passing over nothing.
    assert {"tool-calls", "end-of-call-report", "other", KNOWLEDGE_TOOL} <= label_values
    assert KNOWN_OUTCOMES & label_values
    assert {"query", "documents"} <= label_values
    for value in label_values:
        assert not LONG_DIGIT_RUN.search(value), value
        assert not UUID.search(value), value


async def test_end_of_call_queues_the_follow_up_and_calls_no_llm(
    app: FastAPI, outbox: FakeOutboxRepository, llm: FakeLLMProvider
):
    reply = await post(
        app, call_payload("end-of-call-report", transcript="Hi, I'm Yuri.")
    )

    assert reply == {"status": "recorded"}
    assert llm.prompts == []
    assert sorted(m.type for m in outbox.all()) == sorted(
        [EVENT_CALL_RECORDED, JOB_EXTRACT_BOTTLENECKS, JOB_LEARN_CALLER_PROFILE]
    )


async def test_webhook_request_is_counted_by_event_and_status(app: FastAPI):
    def requests(event: str, status: str) -> float:
        return (
            METRICS.registry.get_sample_value(
                "vapi_webhook_requests_total", {"event": event, "status": status}
            )
            or 0.0
        )

    before = requests("status-update", "ignored")
    await post(app, call_payload("status-update"))

    assert requests("status-update", "ignored") == before + 1


class _Collect(logging.Handler):
    def __init__(self) -> None:
        super().__init__()
        self.addFilter(LogContextFilter())
        self.records: list[logging.LogRecord] = []

    def emit(self, record: logging.LogRecord) -> None:
        self.records.append(record)


async def test_logs_during_a_request_carry_its_context_and_nothing_leaks_after(
    app: FastAPI, agent: Agent, monkeypatch: pytest.MonkeyPatch
):
    # Listen on the use case's own logger and switch it back on: Alembic's
    # fileConfig disables existing loggers when the integration suite runs
    # first in the same session.
    use_case_logger = logging.getLogger("src.application.use_cases.handle_tool_calls")
    monkeypatch.setattr(use_case_logger, "disabled", False)
    previous_level = use_case_logger.level
    # setLevel rather than patching the attribute: it also clears the
    # logger's cached isEnabledFor answers.
    use_case_logger.setLevel(logging.INFO)
    handler = _Collect()
    use_case_logger.addHandler(handler)
    try:
        await post(
            app,
            call_payload(
                "tool-calls",
                toolCalls=[
                    {
                        "id": "tc-1",
                        "function": {
                            "name": KNOWLEDGE_TOOL,
                            "arguments": {"query": "opening hours"},
                        },
                    }
                ],
            ),
        )
    finally:
        use_case_logger.removeHandler(handler)
        use_case_logger.setLevel(previous_level)

    assert handler.records, "the use case logged nothing"
    # The context filter adds these as extra attributes LogRecord does not declare.
    fields = vars(handler.records[-1])
    assert fields["vapi_call_id"] == VAPI_CALL_ID
    assert fields["agent_id"] == str(agent.id)
    assert fields["business_id"] == "acme"
    assert current_log_context() == {}
