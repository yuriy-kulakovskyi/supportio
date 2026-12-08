"""Reads the portal's messages from SQS and hands each to a handler.

Transport only, as uvicorn is for HTTP: it knows nothing about what a
message means. A message is deleted only once its handler returned, which
means its transaction committed. Anything else leaves it on the queue: SQS
hands it out again after the visibility timeout, and after five tries moves
it to the dead-letter queue, which raises an alert.
"""

import asyncio
import logging
from collections.abc import Awaitable, Callable
from typing import Any

from src.infrastructure.messaging.contract import UnreadableMessageError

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
    ) -> None:
        # A boto3 SQS client. Its calls block, so each runs in a thread.
        self._client = client
        self._queue_url = queue_url
        self._handle = handle
        self._wait_seconds = wait_seconds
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
            for message in messages:
                await self._handle_one(message)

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
