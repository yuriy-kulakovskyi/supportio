import uuid
from datetime import timedelta

import pytest

from src.domain.entities.outbox_message import payload_uuid, retry_delay
from src.domain.errors.outbox import INVALID_PAYLOAD, InvalidMessagePayloadError
from src.domain.value_objects.event_envelope import EventEnvelope
from src.tests.fakes.clock import NOW


@pytest.mark.parametrize(
    ("attempts", "seconds"),
    [(0, 30), (1, 60), (2, 120), (3, 240), (6, 1920), (7, 3600), (50, 3600)],
)
def test_backoff_doubles_from_thirty_seconds_and_stops_at_an_hour(attempts, seconds):
    assert retry_delay(attempts) == timedelta(seconds=seconds)


def test_payload_ids_are_parsed_and_a_bad_one_is_a_permanent_error():
    call_id = uuid.uuid4()

    assert payload_uuid({"call_id": str(call_id)}, "call_id") == call_id
    for payload in ({}, {"call_id": None}, {"call_id": "not-a-uuid"}):
        with pytest.raises(InvalidMessagePayloadError) as caught:
            payload_uuid(payload, "call_id")
        assert caught.value.code == INVALID_PAYLOAD


def test_the_envelope_has_the_agreed_shape():
    event_id = uuid.uuid4()
    envelope = EventEnvelope(
        event_id=event_id,
        type="call.recorded",
        occurred_at=NOW,
        payload={"call_id": "c-1"},
    )

    assert envelope.to_dict() == {
        "event_id": str(event_id),
        "type": "call.recorded",
        "version": 1,
        "occurred_at": "2026-12-01T12:00:00+00:00",
        "payload": {"call_id": "c-1"},
    }
