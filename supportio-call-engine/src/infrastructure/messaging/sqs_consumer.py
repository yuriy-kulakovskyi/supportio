"""Reads the portal's messages from SQS and hands each to a handler.

Transport only, as uvicorn is for HTTP: it knows nothing about what a
message means. A message is deleted only once its handler returned, which
means its transaction committed. Anything else leaves it on the queue: SQS
hands it out again after the visibility timeout, and after five tries moves
it to the dead-letter queue, which raises an alert.

A batch is handled one message at a time, and a knowledge snapshot can embed
for minutes: while any message of the batch is still in hand, its visibility
is extended, so SQS never hands it to another worker meanwhile.
"""

import asyncio
import contextlib
import logging
from collections.abc import Awaitable, Callable
from typing import Any

from src.application.handlers.messages.contract import UnreadableMessageError

logger = logging.getLogger(__name__)

MessageHandler = Callable[[str], Awaitable[None]]

# After a failed receive (network, credentials), before trying again.
RECEIVE_RETRY_SECONDS = 5.0
# SQS's own limit for one receive.
MAX_MESSAGES_PER_RECEIVE = 10


class SqsConsumer:
    def __init__(
        self,
        client: Any,
        queue_url: str,
        handle: MessageHandler,
        *,
        wait_seconds: int = 20,
        visibility_seconds: int = 300,
        extend_every_seconds: float = 60.0,
    ) -> None:
        # A boto3 SQS client. Its calls block, so each runs in a thread.
        self._client = client
        self._queue_url = queue_url
        self._handle = handle
        self._wait_seconds = wait_seconds
        self._visibility_seconds = visibility_seconds
        self._extend_every_seconds = extend_every_seconds
        self._stopped = False

    def stop(self) -> None:
        """Finish the messages in hand, then return from `run`. A receive
        already waiting ends within `wait_seconds`."""
        self._stopped = True

    async def run(self) -> None:
        while not self._stopped:
            try:
                messages = await asyncio.to_thread(self._receive)
            except Exception as error:
                # The class only: botocore's text can carry the request.
                logger.error("SQS receive failed: %s", type(error).__name__)
                await asyncio.sleep(RECEIVE_RETRY_SECONDS)
                continue
            await self._handle_batch(messages)

    async def _handle_batch(self, messages: list[dict[str, Any]]) -> None:
        # Receipt handles of the messages not handled yet.
        in_hand = {m["ReceiptHandle"] for m in messages}
        keeper = asyncio.create_task(self._keep_visible(in_hand))
        try:
            for message in messages:
                await self._handle_one(message)
                # Handled or failed: a failed one becomes visible again when
                # its current timeout ends, which is how SQS retries it.
                in_hand.discard(message["ReceiptHandle"])
        finally:
            keeper.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await keeper

    async def _keep_visible(self, in_hand: set[str]) -> None:
        while True:
            await asyncio.sleep(self._extend_every_seconds)
            entries = [
                {
                    "Id": str(index),
                    "ReceiptHandle": handle,
                    "VisibilityTimeout": self._visibility_seconds,
                }
                for index, handle in enumerate(in_hand)
            ]
            if not entries:
                continue
            try:
                await asyncio.to_thread(
                    self._client.change_message_visibility_batch,
                    QueueUrl=self._queue_url,
                    Entries=entries,
                )
            except Exception as error:
                # Not fatal: at worst a slow message is handed out again, and
                # the stale check drops the second copy.
                logger.warning(
                    "Could not extend message visibility (%s)", type(error).__name__
                )

    def _receive(self) -> list[dict[str, Any]]:
        response = self._client.receive_message(
            QueueUrl=self._queue_url,
            MaxNumberOfMessages=MAX_MESSAGES_PER_RECEIVE,
            WaitTimeSeconds=self._wait_seconds,
        )
        return list(response.get("Messages", []))

    async def _handle_one(self, message: dict[str, Any]) -> None:
        message_id = message.get("MessageId", "?")
        try:
            await self._handle(message["Body"])
        except UnreadableMessageError as error:
            logger.error(
                "Unreadable message %s left for the dead-letter queue: %s",
                message_id,
                error,
            )
            return
        except Exception as error:
            # The class only: a query error's text carries its parameters.
            logger.error(
                "Message %s failed (%s); SQS will hand it out again",
                message_id,
                type(error).__name__,
            )
            return

        try:
            await asyncio.to_thread(
                self._client.delete_message,
                QueueUrl=self._queue_url,
                ReceiptHandle=message["ReceiptHandle"],
            )
        except Exception as error:
            # Applied but not deleted: it comes back, and the stale check
            # drops it then.
            logger.warning(
                "Message %s applied but not deleted (%s)",
                message_id,
                type(error).__name__,
            )
