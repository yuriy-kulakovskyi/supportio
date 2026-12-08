import asyncio
import logging
from typing import Any

import pytest

from src.application.handlers.messages.contract import UnreadableMessageError
from src.infrastructure.messaging import sqs_consumer
from src.infrastructure.messaging.sqs_consumer import SqsConsumer

QUEUE = "https://sqs.eu-central-1.amazonaws.com/123/supportio-engine-inbound"


@pytest.fixture(autouse=True)
def _logger_enabled(monkeypatch: pytest.MonkeyPatch) -> None:
    # Alembic's fileConfig, run by the integration fixtures earlier in the
    # session, disables every logger that already exists -- this one included.
    monkeypatch.setattr(sqs_consumer.logger, "disabled", False)


class FakeSqs:
    """Hands out its messages once, then nothing; records deletes."""

    def __init__(self, bodies: list[str]) -> None:
        self.pending = [
            {"MessageId": f"m{i}", "ReceiptHandle": f"r{i}", "Body": body}
            for i, body in enumerate(bodies)
        ]
        self.deleted: list[str] = []
        self.receives = 0
        self.fail_receives = 0
        self.fail_delete = False
        self.fail_visibility = False
        # (receipt handles, timeouts) of each visibility extension.
        self.extended: list[tuple[list[str], set[int]]] = []
        self.consumer: SqsConsumer | None = None

    def receive_message(self, **kwargs: Any) -> dict[str, Any]:
        assert kwargs["QueueUrl"] == QUEUE
        self.receives += 1
        if self.fail_receives:
            self.fail_receives -= 1
            raise ConnectionError("network down")
        messages, self.pending = self.pending, []
        if not messages and self.consumer is not None:
            # Nothing left: end the test's run.
            self.consumer.stop()
        return {"Messages": messages} if messages else {}

    def delete_message(self, **kwargs: Any) -> None:
        if self.fail_delete:
            raise ConnectionError("network down")
        self.deleted.append(kwargs["ReceiptHandle"])

    def change_message_visibility_batch(self, **kwargs: Any) -> None:
        if self.fail_visibility:
            raise ConnectionError("network down")
        self.extended.append(
            (
                sorted(e["ReceiptHandle"] for e in kwargs["Entries"]),
                {e["VisibilityTimeout"] for e in kwargs["Entries"]},
            )
        )


def consumer_for(sqs: FakeSqs, handle) -> SqsConsumer:
    consumer = SqsConsumer(sqs, QUEUE, handle, wait_seconds=0)
    sqs.consumer = consumer
    return consumer


async def run(consumer: SqsConsumer) -> None:
    await asyncio.wait_for(consumer.run(), timeout=5)


async def test_deletes_a_message_once_its_handler_returned():
    handled: list[str] = []

    async def handle(body: str) -> None:
        handled.append(body)

    sqs = FakeSqs(["a", "b"])
    await run(consumer_for(sqs, handle))

    assert handled == ["a", "b"]
    assert sqs.deleted == ["r0", "r1"]


async def test_leaves_an_unreadable_message_for_the_dead_letter_queue(
    caplog: pytest.LogCaptureFixture,
):
    async def handle(body: str) -> None:
        if body == "bad":
            raise UnreadableMessageError("payload.colour: extra_forbidden")

    sqs = FakeSqs(["bad", "good"])
    with caplog.at_level(logging.ERROR):
        await run(consumer_for(sqs, handle))

    assert sqs.deleted == ["r1"]
    assert "payload.colour: extra_forbidden" in caplog.text


async def test_leaves_a_failed_message_for_another_try_without_its_details(
    caplog: pytest.LogCaptureFixture,
):
    async def handle(body: str) -> None:
        raise RuntimeError("SELECT ... secret-param")

    sqs = FakeSqs(["a"])
    with caplog.at_level(logging.ERROR):
        await run(consumer_for(sqs, handle))

    assert sqs.deleted == []
    assert "RuntimeError" in caplog.text
    assert "secret-param" not in caplog.text


async def test_keeps_going_after_a_failed_receive(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(sqs_consumer, "RECEIVE_RETRY_SECONDS", 0)
    handled: list[str] = []

    async def handle(body: str) -> None:
        handled.append(body)

    sqs = FakeSqs(["a"])
    sqs.fail_receives = 1
    await run(consumer_for(sqs, handle))

    assert handled == ["a"]
    assert sqs.receives >= 2


async def test_a_failed_delete_is_survived():
    async def handle(body: str) -> None:
        return None

    sqs = FakeSqs(["a"])
    sqs.fail_delete = True
    await run(consumer_for(sqs, handle))

    assert sqs.deleted == []


async def test_stops_when_asked():
    async def handle(body: str) -> None:
        return None

    sqs = FakeSqs([])
    consumer = SqsConsumer(sqs, QUEUE, handle, wait_seconds=0)
    consumer.stop()

    await run(consumer)

    assert sqs.receives == 0


def slow_consumer(sqs: FakeSqs, handle) -> SqsConsumer:
    consumer = SqsConsumer(
        sqs,
        QUEUE,
        handle,
        wait_seconds=0,
        visibility_seconds=300,
        extend_every_seconds=0.01,
    )
    sqs.consumer = consumer
    return consumer


async def test_keeps_every_message_in_hand_visible_while_a_slow_one_runs():
    async def handle(body: str) -> None:
        if body == "slow":
            await asyncio.sleep(0.05)

    sqs = FakeSqs(["slow", "next"])
    await run(slow_consumer(sqs, handle))

    assert sqs.extended
    # While "slow" ran, both it and the message waiting behind it.
    assert sqs.extended[0] == (["r0", "r1"], {300})
    assert sqs.deleted == ["r0", "r1"]


async def test_stops_extending_once_the_batch_is_done():
    async def handle(body: str) -> None:
        await asyncio.sleep(0.03)

    sqs = FakeSqs(["a"])
    await run(slow_consumer(sqs, handle))
    extensions = len(sqs.extended)
    await asyncio.sleep(0.05)

    assert extensions > 0
    assert len(sqs.extended) == extensions


async def test_a_failed_extension_is_logged_and_the_message_still_handled(
    caplog: pytest.LogCaptureFixture,
):
    async def handle(body: str) -> None:
        await asyncio.sleep(0.03)

    sqs = FakeSqs(["a"])
    sqs.fail_visibility = True
    with caplog.at_level(logging.WARNING):
        await run(slow_consumer(sqs, handle))

    assert sqs.deleted == ["r0"]
    assert "Could not extend message visibility (ConnectionError)" in caplog.text
