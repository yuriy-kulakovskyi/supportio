"""The SQS publisher, with boto3's client stubbed out."""

import json
import uuid
from typing import Any

import pytest

from src.domain.value_objects.event_envelope import EventEnvelope
from src.infrastructure.messaging import SqsEventPublisher
from src.tests.fakes.clock import NOW

QUEUE = "https://sqs.eu-central-1.amazonaws.com/000000000000/portal-inbound"


class StubSqsClient:
    def __init__(self, *, failing: bool = False) -> None:
        self.sent: list[dict[str, Any]] = []
        self.failing = failing

    def send_message(self, **request: Any) -> dict[str, Any]:
        if self.failing:
            raise ConnectionError("endpoint unreachable")
        self.sent.append(request)
        return {"MessageId": "m-1"}


def envelope() -> EventEnvelope:
    return EventEnvelope(
        event_id=uuid.uuid4(),
        type="call.recorded",
        occurred_at=NOW,
        payload={"summary": "Олена перенесла запис."},
    )


async def test_sends_the_envelope_as_unescaped_utf8_json():
    client = StubSqsClient()
    sent = envelope()

    await SqsEventPublisher(client, QUEUE).publish(sent)

    [request] = client.sent
    assert request["QueueUrl"] == QUEUE
    assert "Олена" in request["MessageBody"]
    assert json.loads(request["MessageBody"]) == sent.to_dict()
    assert request["MessageAttributes"] == {
        "event_id": {"DataType": "String", "StringValue": str(sent.event_id)},
        "type": {"DataType": "String", "StringValue": "call.recorded"},
    }


async def test_a_resend_keeps_the_event_id():
    client = StubSqsClient()
    sent = envelope()
    publisher = SqsEventPublisher(client, QUEUE)

    await publisher.publish(sent)
    await publisher.publish(sent)

    first, second = (json.loads(r["MessageBody"]) for r in client.sent)
    assert first["event_id"] == second["event_id"] == str(sent.event_id)


async def test_a_failed_send_raises_so_the_outbox_retries():
    with pytest.raises(ConnectionError):
        await SqsEventPublisher(StubSqsClient(failing=True), QUEUE).publish(envelope())
