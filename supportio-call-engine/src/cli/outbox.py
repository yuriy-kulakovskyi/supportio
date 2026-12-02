"""Look into the outbox, and send failed work round again.

    uv run python -m src.cli.outbox stats
    uv run python -m src.cli.outbox list [--status failed] [--limit 50]
    uv run python -m src.cli.outbox retry <message-id>

`list` shows ids, types, attempts, the last error code and age -- never a
payload. `retry` makes a failed (or backing-off) message due now with its
attempts reset; the worker picks it up on its next loop.
"""

import argparse
import asyncio
import contextlib
import uuid
from datetime import UTC, datetime

from src.application.services.outbox_service import (
    RETRY_NOT_FOUND,
    RETRY_QUEUED,
    OutboxStats,
)
from src.application.use_cases.get_outbox_stats import GetOutboxStatsQuery
from src.application.use_cases.list_outbox_messages import (
    ListOutboxMessagesQuery,
    UnknownStatusError,
)
from src.application.use_cases.retry_outbox_message import RetryOutboxMessageCommand
from src.domain.entities.outbox_message import STATUSES, OutboxMessage
from src.infrastructure.configs import configure_logging
from src.infrastructure.db.session import async_session_factory, engine
from src.infrastructure.dependencies import (
    build_get_outbox_stats,
    build_list_outbox_messages,
    build_retry_outbox_message,
)


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    commands = parser.add_subparsers(dest="command", required=True)

    commands.add_parser("stats", help="Counts by status and the oldest pending age")

    listing = commands.add_parser("list", help="Messages, newest first")
    listing.add_argument("--status", choices=STATUSES, default=None)
    listing.add_argument("--limit", type=int, default=50)

    retry = commands.add_parser("retry", help="Make a failed message due now")
    retry.add_argument("message_id", type=uuid.UUID)
    return parser.parse_args(argv)


def format_age(seconds: float | None) -> str:
    if seconds is None:
        return "-"
    seconds = max(0, int(seconds))
    if seconds < 120:
        return f"{seconds}s"
    if seconds < 2 * 3600:
        return f"{seconds // 60}m"
    if seconds < 2 * 86400:
        return f"{seconds // 3600}h"
    return f"{seconds // 86400}d"


def format_message(message: OutboxMessage, now: datetime) -> str:
    """One line per message. Ids and fixed codes only: payloads stay out."""
    age = (now - message.created_at).total_seconds()
    return (
        f"{message.id}  {message.kind:<5}  {message.type:<22}  "
        f"{message.status:<10}  attempts={message.attempts}  "
        f"error={message.last_error or '-'}  age={format_age(age)}"
    )


def format_stats(stats: OutboxStats) -> list[str]:
    lines = [f"{status:<10} {stats.counts.get(status, 0)}" for status in STATUSES]
    lines.append(f"oldest pending waited {format_age(stats.oldest_pending_seconds)}")
    return lines


async def main() -> None:
    configure_logging()
    args = parse_args()

    try:
        async with async_session_factory() as session:
            if args.command == "stats":
                stats = await build_get_outbox_stats(session).execute(
                    GetOutboxStatsQuery()
                )
                print("\n".join(format_stats(stats)))

            elif args.command == "list":
                try:
                    messages = await build_list_outbox_messages(session).execute(
                        ListOutboxMessagesQuery(status=args.status, limit=args.limit)
                    )
                except UnknownStatusError as exc:
                    raise SystemExit(f"error: {exc}") from None
                if not messages:
                    print("no messages")
                now = datetime.now(UTC)
                for message in messages:
                    print(format_message(message, now))

            elif args.command == "retry":
                request = await build_retry_outbox_message(session).execute(
                    RetryOutboxMessageCommand(args.message_id)
                )
                await session.commit()
                if request.result == RETRY_NOT_FOUND:
                    raise SystemExit(f"error: no message {args.message_id}")
                if request.result != RETRY_QUEUED:
                    status = request.message.status if request.message else "-"
                    raise SystemExit(
                        f"error: message {args.message_id} is {status}; only "
                        "failed or pending messages can be retried"
                    )
                print(f"re-queued {args.message_id}")
    finally:
        await engine.dispose()


if __name__ == "__main__":
    with contextlib.suppress(KeyboardInterrupt):
        asyncio.run(main())
