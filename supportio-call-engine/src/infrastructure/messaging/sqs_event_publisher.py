"""Sends events to the portal's SQS queue.

Raising is "not sent": the outbox tries again later with the same event_id,
which the portal deduplicates on. The body is UTF-8 JSON without ASCII
escaping: an escaped Cyrillic letter takes 6 bytes instead of 2, which could
push a long transcript past the queue's size limit.
"""

import asyncio
import json
from typing import Any

from src.application.ports.event_publisher import EventPublisher
from src.domain.value_objects.event_envelope import EventEnvelope


class SqsEventPublisher(EventPublisher):
    def __init__(self, client: Any, queue_url: str) -> None:
        # A boto3 SQS client. Its calls block, so each runs in a thread.
        self._client = client
        self._queue_url = queue_url

    async def publish(self, envelope: EventEnvelope) -> None:
        await asyncio.to_thread(
            self._client.send_message,
            QueueUrl=self._queue_url,
            MessageBody=json.dumps(envelope.to_dict(), ensure_ascii=False),
            # Readable without parsing the body, e.g. in the console.
            MessageAttributes={
                "event_id": {
                    "DataType": "String",
                    "StringValue": str(envelope.event_id),
                },
                "type": {"DataType": "String", "StringValue": envelope.type},
            },
        )
