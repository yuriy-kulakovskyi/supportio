from datetime import timedelta

import pytest

from src.domain.entities.agent import DEFAULT_SECRET_GRACE, Agent
from src.domain.value_objects.webhook_secret import hash_secret, secret_matches
from src.tests.fakes.clock import NOW


def agent_with(secret: str | None = None) -> Agent:
    agent = Agent(created_at=NOW, name="Bot")
    if secret is not None:
        agent.rotate_webhook_secret(secret, NOW)
    return agent


def test_only_the_hash_is_kept():
    agent = agent_with("raw-secret")

    assert agent.webhook_secret_hash == hash_secret("raw-secret")
    assert "raw-secret" not in repr(agent)


def test_the_matching_secret_is_accepted():
    assert agent_with("raw-secret").accepts_webhook_secret("raw-secret", NOW)


@pytest.mark.parametrize("presented", ["wrong", "", "raw-secret "])
def test_anything_else_is_refused(presented):
    assert not agent_with("raw-secret").accepts_webhook_secret(presented, NOW)


def test_an_agent_without_a_secret_accepts_nothing():
    agent = agent_with()

    assert not agent.accepts_webhook_secret("", NOW)
    assert not agent.accepts_webhook_secret("anything", NOW)


def test_the_first_secret_has_no_previous_one():
    agent = agent_with("first")

    assert agent.previous_webhook_secret_hash is None
    assert agent.previous_secret_valid_until is None


def test_rotation_keeps_the_previous_secret_inside_the_grace_period():
    agent = agent_with("old")
    agent.rotate_webhook_secret("new", NOW)
    just_before = NOW + DEFAULT_SECRET_GRACE - timedelta(seconds=1)

    assert agent.accepts_webhook_secret("new", just_before)
    assert agent.accepts_webhook_secret("old", just_before)


def test_the_previous_secret_expires_with_its_grace_period():
    agent = agent_with("old")
    agent.rotate_webhook_secret("new", NOW, grace=timedelta(minutes=5))

    assert not agent.accepts_webhook_secret("old", NOW + timedelta(minutes=5))
    assert agent.accepts_webhook_secret("new", NOW + timedelta(days=30))


def test_re_sending_the_current_secret_does_not_restart_the_grace_period():
    agent = agent_with("old")
    agent.rotate_webhook_secret("new", NOW)
    valid_until = agent.previous_secret_valid_until

    agent.rotate_webhook_secret("new", NOW + timedelta(minutes=30))

    assert agent.previous_secret_valid_until == valid_until
    assert agent.accepts_webhook_secret("old", NOW + timedelta(minutes=45))


def test_an_empty_secret_cannot_be_set():
    with pytest.raises(ValueError):
        agent_with("")


def test_secret_matches_needs_both_sides():
    assert not secret_matches("x", None)
    assert not secret_matches("", hash_secret(""))
