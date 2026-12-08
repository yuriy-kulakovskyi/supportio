from dataclasses import replace
from datetime import timedelta

from src.domain.entities.agent import Agent, AgentSnapshot
from src.domain.value_objects.business import BusinessSlug
from src.tests.fakes.clock import NOW

LATER = NOW + timedelta(hours=1)

SNAPSHOT = AgentSnapshot(
    external_id="portal-agent-1",
    vapi_assistant_id="asst-1",
    business_id=BusinessSlug("684b9560-cd21-4ea2-ae14-b5107b470cda"),
    name="Front desk",
    description="Bookings for Acme",
    system_prompt="You answer calls for Acme.",
    greeting="Hi!",
    voice="vapi:Elliot",
    language="uk",
    llm_model="openai/gpt-oss-120b",
    temperature=0.7,
    max_call_duration=600,
    is_active=True,
    updated_at=NOW,
)


def test_a_new_agent_takes_every_field_of_the_snapshot():
    agent = Agent.from_snapshot(SNAPSHOT, NOW)

    assert agent.external_id == "portal-agent-1"
    assert agent.vapi_assistant_id == "asst-1"
    assert agent.description == "Bookings for Acme"
    assert agent.language == "uk"
    assert agent.max_call_duration == 600
    assert agent.source_updated_at == NOW
    assert agent.created_at == NOW


def test_applying_a_snapshot_keeps_what_the_engine_owns():
    agent = Agent.from_snapshot(SNAPSHOT, NOW)
    agent.rotate_webhook_secret("secret", NOW)
    agent_id, secret_hash = agent.id, agent.webhook_secret_hash

    agent.apply_snapshot(replace(SNAPSHOT, name="Reception", updated_at=LATER), LATER)

    assert agent.name == "Reception"
    assert agent.id == agent_id
    assert agent.created_at == NOW
    assert agent.webhook_secret_hash == secret_hash
    assert agent.source_updated_at == LATER
    assert agent.updated_at == LATER


def test_a_change_no_newer_than_the_last_one_is_stale():
    agent = Agent.from_snapshot(SNAPSHOT, NOW)

    assert agent.is_stale(NOW)
    assert agent.is_stale(NOW - timedelta(seconds=1))
    assert not agent.is_stale(LATER)


def test_an_agent_that_never_had_a_snapshot_is_never_stale():
    assert not Agent(name="Bot", created_at=NOW).is_stale(NOW)


def test_deactivated_by_the_business_stops_taking_calls():
    agent = Agent.from_snapshot(SNAPSHOT, NOW)

    agent.deactivated_by_business(LATER, LATER)

    assert not agent.is_active
    assert agent.source_updated_at == LATER
