"""Formatter output and log-context scoping.

Records are built and formatted directly rather than captured through
`caplog`: Alembic's `fileConfig` disables existing loggers when the
integration suite runs first, and these tests must not care about that.
"""

import json
import logging
import sys
import uuid

from src.domain.value_objects.business import BusinessSlug
from src.infrastructure.configs.logging_config import (
    JsonFormatter,
    LogContextFilter,
    TextFormatter,
)
from src.infrastructure.log_context import ContextVarLogContext, current_log_context

AGENT_ID = uuid.UUID("11111111-2222-3333-4444-555555555555")


def make_record(message: str, *args: object) -> logging.LogRecord:
    record = logging.LogRecord(
        name="src.some.module",
        level=logging.INFO,
        pathname=__file__,
        lineno=1,
        msg=message,
        args=args,
        exc_info=None,
    )
    LogContextFilter().filter(record)
    return record


def test_json_line_carries_the_basics_and_the_call_context():
    log_context = ContextVarLogContext()
    with log_context.request_scope("vapi-call-1"):
        log_context.bind_agent(AGENT_ID)
        log_context.bind_business(BusinessSlug("acme"))
        record = make_record("Tool %s answered", "search_knowledge_base")

    line = JsonFormatter().format(record)

    assert "\n" not in line
    entry = json.loads(line)
    assert entry["level"] == "INFO"
    assert entry["logger"] == "src.some.module"
    assert entry["message"] == "Tool search_knowledge_base answered"
    assert entry["timestamp"].endswith("+00:00")
    assert entry["vapi_call_id"] == "vapi-call-1"
    assert entry["agent_id"] == str(AGENT_ID)
    assert entry["business_id"] == "acme"


def test_json_line_leaves_out_context_that_was_never_bound():
    entry = json.loads(JsonFormatter().format(make_record("hello")))

    assert set(entry) == {"timestamp", "level", "logger", "message"}


def test_json_line_masks_phone_numbers_in_the_message():
    entry = json.loads(
        JsonFormatter().format(make_record("unrouted %s", "+380671234567"))
    )

    assert entry["message"] == "unrouted +38067***4567"


def test_json_line_includes_the_exception():
    try:
        raise RuntimeError("boom")
    except RuntimeError:
        record = make_record("failed")
        record.exc_info = sys.exc_info()

    entry = json.loads(JsonFormatter().format(record))

    assert "RuntimeError: boom" in entry["exception"]


def test_text_line_appends_context_only_when_there_is_some():
    log_context = ContextVarLogContext()
    with log_context.request_scope("vapi-call-1"):
        with_context = TextFormatter().format(make_record("inside"))
    without_context = TextFormatter().format(make_record("outside"))

    assert with_context.endswith("src.some.module: inside [vapi_call_id=vapi-call-1]")
    assert without_context.endswith("src.some.module: outside")


def test_request_scope_forgets_everything_bound_inside_it():
    log_context = ContextVarLogContext()

    with log_context.request_scope("vapi-call-1"):
        log_context.bind_agent(AGENT_ID)
        log_context.bind_business(BusinessSlug("acme"))
        assert current_log_context() == {
            "vapi_call_id": "vapi-call-1",
            "agent_id": str(AGENT_ID),
            "business_id": "acme",
        }

    assert current_log_context() == {}


def test_request_scope_is_cleared_even_when_the_request_fails():
    log_context = ContextVarLogContext()

    try:
        with log_context.request_scope("vapi-call-1"):
            log_context.bind_agent(AGENT_ID)
            raise RuntimeError("handler blew up")
    except RuntimeError:
        pass

    assert current_log_context() == {}


def test_a_new_request_does_not_inherit_the_previous_ones_agent():
    log_context = ContextVarLogContext()
    with log_context.request_scope("vapi-call-1"):
        log_context.bind_agent(AGENT_ID)

    with log_context.request_scope("vapi-call-2"):
        assert current_log_context() == {"vapi_call_id": "vapi-call-2"}
