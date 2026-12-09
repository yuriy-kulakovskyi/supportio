"""Webhook authentication through the real app, with storage faked out."""

import logging
from datetime import timedelta

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from src.application.services.agent_service import AgentService
from src.application.use_cases import authenticate_webhook
from src.application.use_cases.authenticate_webhook import AuthenticateWebhookUseCase
from src.application.use_cases.route_inbound_call import (
    RouteDecision,
    RouteInboundCallCommand,
)
from src.domain.entities.agent import Agent
from src.infrastructure import dependencies
from src.infrastructure.metrics import METRICS
from src.main import app as real_app
from src.tests.fakes import FakeAgentRepository
from src.tests.fakes.clock import NOW, FixedClock
from src.tests.fakes.locks import FakeLocks

ASSISTANT_ID = "asst-1"
SECRET = "current-secret"
OLD_SECRET = "previous-secret"


@pytest.fixture(autouse=True)
def _logger_enabled(monkeypatch: pytest.MonkeyPatch) -> None:
    # Alembic's fileConfig, run by the integration fixtures earlier in the
    # session, disables every logger that already exists -- this one included.
    monkeypatch.setattr(authenticate_webhook.logger, "disabled", False)


def make_agent(**fields) -> Agent:
    agent = Agent(created_at=NOW, name="Bot", vapi_assistant_id=ASSISTANT_ID, **fields)
    agent.rotate_webhook_secret(OLD_SECRET, NOW - timedelta(days=1))
    # Rotated just now: the old secret is in its grace period.
    agent.rotate_webhook_secret(SECRET, NOW)
    return agent


def app_with(
    agents: list[Agent],
    *,
    enabled: bool = True,
    clock: FixedClock | None = None,
    routing_secret: str | None = None,
) -> FastAPI:
    repository = FakeAgentRepository(agents)
    use_case = AuthenticateWebhookUseCase(
        AgentService(repository, clock or FixedClock(), FakeLocks()),
        enabled=enabled,
        routing_secret=routing_secret,
    )
    real_app.dependency_overrides = {
        dependencies.get_authenticate_webhook_use_case: lambda: use_case
    }
    return real_app


@pytest.fixture(autouse=True)
def _reset_overrides():
    yield
    real_app.dependency_overrides = {}


def payload(assistant_id: str | None = ASSISTANT_ID, nested: bool = True) -> dict:
    # A type that is answered without touching anything past authentication.
    message: dict = {"type": "status-update"}
    if nested:
        message["call"] = {"id": "call-1", "assistantId": assistant_id}
    else:
        message["assistant"] = {"id": assistant_id}
    return {"message": message}


async def post(app: FastAPI, body: dict, headers: dict | None = None) -> int:
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as client:
        response = await client.post("/vapi/webhook", json=body, headers=headers)
    if response.status_code == 401:
        # Which check failed is never told to the caller.
        assert response.json() == {"detail": "Unauthorized"}
    return response.status_code


async def test_the_current_secret_is_accepted():
    app = app_with([make_agent()])

    assert await post(app, payload(), {"X-Vapi-Secret": SECRET}) == 200


async def test_a_bearer_token_and_the_top_level_assistant_are_accepted_too():
    app = app_with([make_agent()])

    status = await post(
        app, payload(nested=False), {"Authorization": f"Bearer {SECRET}"}
    )

    assert status == 200


async def test_the_previous_secret_works_during_its_grace_period():
    app = app_with([make_agent()], clock=FixedClock(NOW + timedelta(minutes=59)))

    assert await post(app, payload(), {"X-Vapi-Secret": OLD_SECRET}) == 200


async def test_the_previous_secret_is_refused_after_its_grace_period():
    app = app_with([make_agent()], clock=FixedClock(NOW + timedelta(hours=1)))

    assert await post(app, payload(), {"X-Vapi-Secret": OLD_SECRET}) == 401


def without_secret() -> Agent:
    return Agent(created_at=NOW, name="Bot", vapi_assistant_id=ASSISTANT_ID)


GOOD = {"X-Vapi-Secret": SECRET}


@pytest.mark.parametrize(
    ("agents", "body", "headers", "reason"),
    [
        ([make_agent()], payload(), {}, "missing_secret"),
        ([make_agent()], payload(), {"Authorization": "Basic x"}, "missing_secret"),
        ([make_agent()], payload("asst-other"), GOOD, "unknown_assistant"),
        ([make_agent()], payload(None), GOOD, "unknown_assistant"),
        ([make_agent(is_active=False)], payload(), GOOD, "inactive_agent"),
        ([without_secret()], payload(), GOOD, "no_secret_configured"),
        ([make_agent()], payload(), {"X-Vapi-Secret": "wrong"}, "secret_mismatch"),
    ],
)
async def test_each_refusal_is_a_bare_401_logged_by_reason_only(
    agents, body, headers, reason, caplog
):
    app = app_with(agents)

    with caplog.at_level(logging.WARNING):
        status = await post(app, body, headers)

    assert status == 401
    messages = [r.getMessage() for r in caplog.records]
    assert messages == [f"Webhook call refused: {reason}"]
    assert not any(SECRET in m or "wrong" in m for m in messages)


async def test_a_refusal_is_counted_as_unauthorized():
    app = app_with([make_agent()])

    def refused() -> float:
        return (
            METRICS.registry.get_sample_value(
                "vapi_webhook_requests_total",
                {"event": "status-update", "status": "unauthorized"},
            )
            or 0.0
        )

    before = refused()
    await post(app, payload(), {"X-Vapi-Secret": "wrong"})

    assert refused() == before + 1


async def test_with_checking_off_no_secret_is_needed():
    app = app_with([], enabled=False)

    assert await post(app, payload("asst-anything")) == 200


ROUTING_SECRET = "routing-secret"
# Before any assistant: no assistant id anywhere in it.
ASSISTANT_REQUEST = {"message": {"type": "assistant-request"}}


class RefuseEveryCall:
    """Stands in for routing, which has its own tests."""

    async def execute(self, command: RouteInboundCallCommand) -> RouteDecision:
        return RouteDecision(refusal="no")


async def test_an_assistant_request_carries_the_routing_secret():
    app = app_with([make_agent()], routing_secret=ROUTING_SECRET)
    app.dependency_overrides[dependencies.get_route_inbound_call_use_case] = (
        RefuseEveryCall
    )

    status = await post(app, ASSISTANT_REQUEST, {"X-Vapi-Secret": ROUTING_SECRET})

    assert status == 200


@pytest.mark.parametrize(
    ("routing_secret", "headers", "reason"),
    [
        (ROUTING_SECRET, {}, "missing_secret"),
        (ROUTING_SECRET, GOOD, "routing_secret_mismatch"),
        (None, {"X-Vapi-Secret": ROUTING_SECRET}, "routing_secret_not_configured"),
    ],
)
async def test_an_assistant_request_never_accepts_an_agents_secret(
    routing_secret, headers, reason, caplog
):
    app = app_with([make_agent()], routing_secret=routing_secret)

    with caplog.at_level(logging.WARNING):
        status = await post(app, ASSISTANT_REQUEST, headers)

    assert status == 401
    assert [r.getMessage() for r in caplog.records] == [
        f"Webhook call refused: {reason}"
    ]
