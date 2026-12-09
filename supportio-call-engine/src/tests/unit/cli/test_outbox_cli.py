import uuid
from datetime import timedelta

import pytest

from src.application.services.outbox_service import OutboxStats
from src.cli.outbox import format_age, format_message, format_stats, parse_args
from src.domain.entities.outbox_message import (
    JOB_EXTRACT_BOTTLENECKS,
    KIND_JOB,
    STATUS_FAILED,
    OutboxMessage,
)
from src.tests.fakes.clock import NOW


def test_a_listed_message_shows_ids_and_codes_never_its_payload():
    message = OutboxMessage(
        kind=KIND_JOB,
        type=JOB_EXTRACT_BOTTLENECKS,
        payload={"call_id": "call-from-payload", "note": "+380509998877 said hi"},
        status=STATUS_FAILED,
        attempts=8,
        last_error="TimeoutError",
        created_at=NOW,
    )

    line = format_message(message, NOW + timedelta(hours=3))

    assert str(message.id) in line
    assert "extract_bottlenecks" in line
    assert "attempts=8" in line
    assert "error=TimeoutError" in line
    assert "age=3h" in line
    assert "380509998877" not in line
    assert "call-from-payload" not in line


@pytest.mark.parametrize(
    ("seconds", "shown"),
    [(None, "-"), (5, "5s"), (600, "10m"), (3 * 3600, "3h"), (3 * 86400, "3d")],
)
def test_ages_are_short(seconds, shown):
    assert format_age(seconds) == shown


def test_stats_show_every_status_and_the_oldest_wait():
    lines = format_stats(OutboxStats(counts={"failed": 2}, oldest_pending_seconds=None))

    assert lines == [
        "pending    0",
        "processing 0",
        "done       0",
        "failed     2",
        "oldest pending waited -",
    ]


def test_commands_parse():
    message_id = uuid.uuid4()

    assert parse_args(["list", "--status", "failed"]).status == "failed"
    assert parse_args(["retry", str(message_id)]).message_id == message_id
    assert parse_args(["stats"]).command == "stats"
    with pytest.raises(SystemExit):
        parse_args(["list", "--status", "stuck"])
