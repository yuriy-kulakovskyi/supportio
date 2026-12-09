"""The SQS consumer and publisher against moto's in-memory SQS: real boto3
requests and queue behaviour (visibility, redrive), no network."""

import asyncio
import json
import logging
import uuid
from collections.abc import Iterator
from typing import Any

import boto3
import pytest
from moto import mock_aws

from src.application.handlers.messages.contract import UnreadableMessageError
from src.domain.value_objects.event_envelope import EventEnvelope
from src.infrastructure.messaging import SqsEventPublisher, sqs_consumer
from src.infrastructure.messaging.sqs_consumer import SqsConsumer
from src.tests.fakes.clock import NOW

REGION = "eu-central-1"


@pytest.fixture(autouse=True)
def _logger_enabled(monkeypatch: pytest.MonkeyPatch) -> None:
    # Alembic's fileConfig, run by the integration fixtures earlier in the
    # session, disables every logger that already exists -- this one included.
    monkeypatch.setattr(sqs_consumer.logger, "disabled", False)


@pytest.fixture
def sqs(monkeypatch: pytest.MonkeyPatch) -> Iterator[Any]:
    # Never the developer's own credentials, even by accident.
    for name, value in {
        "AWS_ACCESS_KEY_ID": "testing",
        "AWS_SECRET_ACCESS_KEY": "testing",
        "AWS_SESSION_TOKEN": "testing",
    }.items():
        monkeypatch.setenv(name, value)
    monkeypatch.delenv("AWS_PROFILE", raising=False)
    with mock_aws():
        yield boto3.client("sqs", region_name=REGION)


def queues(sqs: Any, max_receives: int = 1) -> tuple[str, str]:
    """A queue and its dead-letter queue, set up as Terraform does, but with
    no visibility timeout so a test sees each step at once."""
    dlq = sqs.create_queue(QueueName="inbound-dlq")["QueueUrl"]
    dlq_arn = sqs.get_queue_attributes(QueueUrl=dlq, AttributeNames=["QueueArn"])[
        "Attributes"
    ]["QueueArn"]
    queue = sqs.create_queue(
        QueueName="inbound",
        Attributes={
            "VisibilityTimeout": "0",
            "RedrivePolicy": json.dumps(
                {"deadLetterTargetArn": dlq_arn, "maxReceiveCount": str(max_receives)}
            ),
        },
    )["QueueUrl"]
    return queue, dlq


def waiting(sqs: Any, queue: str) -> int:
    attributes = sqs.get_queue_attributes(
        QueueUrl=queue,
        AttributeNames=[
            "ApproximateNumberOfMessages",
            "ApproximateNumberOfMessagesNotVisible",
        ],
    )["Attributes"]
    return sum(int(count) for count in attributes.values())


def drain(sqs: Any, queue: str) -> list[dict[str, Any]]:
    return sqs.receive_message(
        QueueUrl=queue, MaxNumberOfMessages=10, MessageAttributeNames=["All"]
    ).get("Messages", [])


def consumer(sqs: Any, queue: str, handle, **options) -> SqsConsumer:
    return SqsConsumer(sqs, queue, handle, wait_seconds=0, **options)


async def run_until(consumer: SqsConsumer, done: asyncio.Event) -> None:
    async def stop_when_done() -> None:
        await done.wait()
        consumer.stop()

    await asyncio.wait_for(asyncio.gather(consumer.run(), stop_when_done()), timeout=10)


def envelope() -> EventEnvelope:
    return EventEnvelope(
        event_id=uuid.uuid4(),
        type="call.recorded",
        occurred_at=NOW,
        payload={"summary": "Олена перенесла запис на п'ятницю."},
    )


async def test_an_event_lands_on_the_queue_with_its_envelope(sqs):
    queue, _ = queues(sqs)
    sent = envelope()

    await SqsEventPublisher(sqs, queue).publish(sent)

    [message] = drain(sqs, queue)
    assert json.loads(message["Body"]) == sent.to_dict()
    # Unescaped UTF-8, as it went out.
    assert "Олена" in message["Body"]
    attributes = message["MessageAttributes"]
    assert attributes["event_id"]["StringValue"] == str(sent.event_id)
    assert attributes["type"]["StringValue"] == "call.recorded"


async def test_a_resent_event_keeps_its_event_id(sqs):
    queue, _ = queues(sqs)
    sent = envelope()
    publisher = SqsEventPublisher(sqs, queue)

    await publisher.publish(sent)
    await publisher.publish(sent)

    ids = {json.loads(m["Body"])["event_id"] for m in drain(sqs, queue)}
    assert ids == {str(sent.event_id)}


async def test_a_handled_message_is_deleted(sqs):
    queue, dlq = queues(sqs)
    sqs.send_message(QueueUrl=queue, MessageBody='{"hello": "engine"}')
    handled: list[str] = []
    done = asyncio.Event()

    async def handle(body: str) -> None:
        handled.append(body)
        done.set()

    await run_until(consumer(sqs, queue, handle), done)

    assert handled == ['{"hello": "engine"}']
    assert (waiting(sqs, queue), waiting(sqs, dlq)) == (0, 0)


async def test_an_unreadable_message_ends_in_the_dead_letter_queue(sqs, caplog):
    queue, dlq = queues(sqs)
    sqs.send_message(QueueUrl=queue, MessageBody="not json")
    done = asyncio.Event()

    async def handle(body: str) -> None:
        done.set()
        raise UnreadableMessageError("The body is not JSON")

    with caplog.at_level(logging.ERROR):
        await run_until(consumer(sqs, queue, handle), done)
    # Not deleted: the next receive past maxReceiveCount redrives it.
    assert drain(sqs, queue) == []

    [dead] = drain(sqs, dlq)
    assert dead["Body"] == "not json"
    assert "left for the dead-letter queue" in caplog.text


async def test_a_failed_message_is_handed_out_again(sqs):
    # Room for the retry, as in Terraform: one failure is no dead letter.
    queue, _ = queues(sqs, max_receives=5)
    sqs.send_message(QueueUrl=queue, MessageBody="{}")
    attempts = 0
    done = asyncio.Event()

    async def handle(body: str) -> None:
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            raise ConnectionError("database restarting")
        done.set()

    await run_until(consumer(sqs, queue, handle), done)

    assert attempts == 2
    assert waiting(sqs, queue) == 0


async def test_a_slow_message_keeps_its_visibility(sqs, caplog):
    queue, _ = queues(sqs)
    sqs.send_message(QueueUrl=queue, MessageBody="{}")
    done = asyncio.Event()

    async def handle(body: str) -> None:
        # Long enough for several extensions.
        await asyncio.sleep(0.2)
        done.set()

    with caplog.at_level(logging.WARNING):
        await run_until(consumer(sqs, queue, handle, extend_every_seconds=0.05), done)

    # Every extension was accepted by SQS for this receipt handle.
    assert "Could not extend message visibility" not in caplog.text
    assert waiting(sqs, queue) == 0
