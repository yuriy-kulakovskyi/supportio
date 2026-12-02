"""Outbox messages that can never succeed, however often they are retried."""

UNKNOWN_TYPE = "unknown_type"
INVALID_PAYLOAD = "invalid_payload"


class PermanentMessageError(Exception):
    """Retrying would only fail the same way: the message is failed at once.

    `code` is what is stored as the message's last error: a fixed string,
    never anything taken from the message itself.
    """

    code: str = "permanent_error"


class UnknownMessageTypeError(PermanentMessageError):
    code = UNKNOWN_TYPE

    def __init__(self, kind: str, message_type: str) -> None:
        super().__init__(f"No handler for {kind} type {message_type!r}")
        self.kind = kind
        self.message_type = message_type


class InvalidMessagePayloadError(PermanentMessageError):
    code = INVALID_PAYLOAD

    def __init__(self, key: str) -> None:
        super().__init__(f"Payload field {key!r} is missing or malformed")
        self.key = key
