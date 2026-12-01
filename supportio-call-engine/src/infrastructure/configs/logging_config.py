"""Process-wide logging: one handler, one format, call context on every line.

Named `logging_config` rather than `logging` so it can never shadow the
standard library module for code that sits next to it.

Two formats, chosen by `settings.log_format`:

* ``text`` -- for a terminal: the usual one-liner, with the call context
  appended only when there is one.
* ``json`` -- one object per line, for a log shipper. Standard library only;
  the format is small enough that a dependency would cost more than it saves.
"""

import json
import logging
import re
import sys
from datetime import UTC, datetime
from typing import Any, TextIO

from src.config import settings
from src.domain.value_objects.phone import mask_phone
from src.infrastructure.log_context import CONTEXT_FIELD_NAMES, current_log_context

TEXT_FORMAT = "%(asctime)s %(levelname)s %(name)s: %(message)s"

# uvicorn installs handlers of its own before it imports the app. Left alone,
# its lines would come out in its format while everything else is JSON.
UVICORN_LOGGERS = ("uvicorn", "uvicorn.error", "uvicorn.access")

# A last line of defence, not the policy: call sites mask numbers themselves
# with `mask_phone`. This catches an E.164 number that reaches a message
# anyway, e.g. an `E164Number` formatted with %s.
_E164_IN_TEXT = re.compile(r"(?<![\w*+])\+\d{7,15}\b")


def redact(text: str) -> str:
    return _E164_IN_TEXT.sub(lambda match: mask_phone(match.group()), text)


class LogContextFilter(logging.Filter):
    """Copy the call context onto the record while it is still in scope.

    Done when the record is handled rather than when it is formatted, so the
    fields survive a handler that formats later or on another thread.
    """

    def filter(self, record: logging.LogRecord) -> bool:
        context = current_log_context()
        for name in CONTEXT_FIELD_NAMES:
            setattr(record, name, context.get(name))
        return True


def _record_context(record: logging.LogRecord) -> dict[str, str]:
    context = {}
    for name in CONTEXT_FIELD_NAMES:
        value = getattr(record, name, None)
        if value is not None:
            context[name] = value
    return context


class TextFormatter(logging.Formatter):
    def __init__(self) -> None:
        super().__init__(TEXT_FORMAT)

    def format(self, record: logging.LogRecord) -> str:
        line = redact(super().format(record))
        context = _record_context(record)
        if not context:
            return line
        suffix = " ".join(f"{key}={value}" for key, value in context.items())
        # On the first line, so a traceback below it stays one clean block.
        first, newline, rest = line.partition("\n")
        return f"{first} [{suffix}]{newline}{rest}"


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        entry: dict[str, Any] = {
            "timestamp": datetime.fromtimestamp(record.created, UTC).isoformat(
                timespec="milliseconds"
            ),
            "level": record.levelname,
            "logger": record.name,
            "message": redact(record.getMessage()),
        }
        entry.update(_record_context(record))
        if record.exc_info:
            entry["exception"] = redact(self.formatException(record.exc_info))
        if record.stack_info:
            entry["stack"] = redact(self.formatStack(record.stack_info))
        # default=str: a stray non-JSON value costs a quoted repr, never the
        # log line itself.
        return json.dumps(entry, ensure_ascii=False, default=str)


def build_handler(
    log_format: str = "text", stream: TextIO | None = None
) -> logging.Handler:
    handler = logging.StreamHandler(stream or sys.stderr)
    handler.setFormatter(JsonFormatter() if log_format == "json" else TextFormatter())
    handler.addFilter(LogContextFilter())
    return handler


def configure_logging(
    level: str | None = None,
    log_format: str | None = None,
    stream: TextIO | None = None,
) -> None:
    """Install the one root handler. Safe to call more than once.

    Arguments override the settings; the app and the CLIs pass none.
    """
    root = logging.getLogger()
    for existing in list(root.handlers):
        root.removeHandler(existing)
    root.addHandler(build_handler(log_format or settings.log_format, stream))
    root.setLevel((level or settings.log_level).upper())

    for name in UVICORN_LOGGERS:
        uvicorn_logger = logging.getLogger(name)
        # Only re-route loggers uvicorn actually gave a handler. One it left
        # with no handler and not propagating -- the access log under
        # --no-access-log -- was switched off on purpose, and stays off.
        if uvicorn_logger.handlers:
            uvicorn_logger.handlers.clear()
            uvicorn_logger.propagate = True
