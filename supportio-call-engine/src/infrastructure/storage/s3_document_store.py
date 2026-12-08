"""Knowledge documents from the S3 bucket the portal writes to.

The supportio-engine user may only s3:GetObject there, so this only reads.
"""

import asyncio
from typing import Any

from src.application.ports.document_store import DocumentStore
from src.domain.errors.knowledge import UnreadableDocumentError


class S3DocumentStore(DocumentStore):
    def __init__(self, client: Any, bucket: str) -> None:
        # A boto3 S3 client. Its calls block, so each runs in a thread.
        self._client = client
        self._bucket = bucket

    async def read(self, key: str) -> str:
        body = await asyncio.to_thread(self._get, key)
        try:
            return body.decode("utf-8")
        except UnicodeDecodeError:
            raise UnreadableDocumentError("The document is not UTF-8 text") from None

    def _get(self, key: str) -> bytes:
        response = self._client.get_object(Bucket=self._bucket, Key=key)
        return response["Body"].read()
