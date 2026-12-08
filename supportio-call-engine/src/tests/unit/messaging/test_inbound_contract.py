"""The portal's messages as this service reads them (Phase 3, P3-1)."""

import copy
import json
from pathlib import Path

import pytest

from src.infrastructure.messaging.contract import (
    AgentDeleted,
    AgentUpserted,
    UnreadableMessageError,
    UnsupportedMessageError,
    parse_inbound,
)

EXAMPLES = Path("src/infrastructure/messaging/contract/examples")


def example(name: str) -> dict:
    return json.loads((EXAMPLES / f"{name}.json").read_text())


def test_the_upserted_example_parses():
    envelope, payload = parse_inbound(example("agent.upserted"))

    assert envelope.type == "agent.upserted"
    assert isinstance(payload, AgentUpserted)
    assert payload.phone_numbers[0].provider == "twilio"
    assert payload.webhook_secret is not None


def test_the_deleted_example_parses():
    _, payload = parse_inbound(example("agent.deleted"))

    assert isinstance(payload, AgentDeleted)


def test_the_secret_is_optional():
    message = example("agent.upserted")
    del message["payload"]["webhook_secret"]

    _, payload = parse_inbound(message)

    assert isinstance(payload, AgentUpserted)
    assert payload.webhook_secret is None


@pytest.mark.parametrize(
    ("field", "value"), [("type", "agent.renamed"), ("version", 2)]
)
def test_refuses_an_unknown_type_or_version(field: str, value: object):
    message = example("agent.upserted")
    message[field] = value

    with pytest.raises(UnsupportedMessageError):
        parse_inbound(message)


def test_refuses_an_unknown_field_in_the_payload():
    message = example("agent.upserted")
    message["payload"]["colour"] = "blue"

    with pytest.raises(UnreadableMessageError):
        parse_inbound(message)


def test_refuses_an_unknown_field_in_the_envelope():
    message = example("agent.deleted")
    message["extra"] = True

    with pytest.raises(UnreadableMessageError):
        parse_inbound(message)


def test_refuses_a_timestamp_without_a_time_zone():
    message = example("agent.deleted")
    message["payload"]["updated_at"] = "2026-12-09T10:00:00"

    with pytest.raises(UnreadableMessageError):
        parse_inbound(message)


def test_never_shows_the_secret_in_a_repr_or_an_error():
    message = example("agent.upserted")
    secret = message["payload"]["webhook_secret"]
    _, payload = parse_inbound(message)
    assert secret not in repr(payload)

    broken = copy.deepcopy(message)
    broken["payload"]["max_call_duration"] = "long"
    with pytest.raises(UnreadableMessageError) as error:
        parse_inbound(broken)
    assert str(error.value) == "max_call_duration: int_parsing"
    assert secret not in str(error.value)
