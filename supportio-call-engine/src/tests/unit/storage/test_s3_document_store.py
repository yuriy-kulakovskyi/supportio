import io
from typing import Any

import pytest

from src.domain.errors.knowledge import UnreadableDocumentError
from src.infrastructure.storage.s3_document_store import S3DocumentStore

KEY = "acme/2026-12-08T10:00:00.000Z/doc_1.md"
# Joined, so no escape sits against a Cyrillic word.
TEXT = "\n".join(["# FAQ", "Ми відкриті з 9."])


class StubS3:
    def __init__(self, body: bytes | None = None, error: Exception | None = None):
        self._body = body
        self._error = error
        self.calls: list[dict[str, Any]] = []

    def get_object(self, **kwargs: Any) -> dict[str, Any]:
        self.calls.append(kwargs)
        if self._error is not None:
            raise self._error
        return {"Body": io.BytesIO(self._body or b"")}


async def test_reads_the_key_from_the_bucket_as_utf8_text():
    s3 = StubS3(TEXT.encode())

    text = await S3DocumentStore(s3, "supportio-knowledge-test").read(KEY)

    assert text == TEXT
    assert s3.calls == [{"Bucket": "supportio-knowledge-test", "Key": KEY}]


async def test_a_document_that_is_not_utf8_is_unreadable():
    s3 = StubS3(b"\xff\xfe not text")

    with pytest.raises(UnreadableDocumentError):
        await S3DocumentStore(s3, "bucket").read(KEY)


async def test_a_store_error_passes_on_so_the_message_is_retried():
    s3 = StubS3(error=RuntimeError("NoSuchKey"))

    with pytest.raises(RuntimeError, match="NoSuchKey"):
        await S3DocumentStore(s3, "bucket").read(KEY)
