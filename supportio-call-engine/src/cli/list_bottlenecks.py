"""Show what an agent has learned to resolve.

Lists the resolved cases extracted from this agent's finished calls, newest
first -- the same rows `search_resolved_cases` matches against during a call.

    uv run python -m src.cli.list_bottlenecks --number +380671234567

With `--business` it shows the business-wide view instead: every case the
agents of this agent's business share, which is exactly what a live call
retrieves. The agent's own number stays the only identity input, so this
cannot be pointed at another business.

Nothing here writes: the rows are produced by the end-of-call report.
"""

import argparse
import asyncio
import contextlib

from src.application.use_cases.list_agent_bottlenecks import (
    ListAgentBottlenecksQuery,
)
from src.application.use_cases.list_business_bottlenecks import (
    ListBusinessBottlenecksQuery,
)
from src.application.use_cases.resolve_agent_by_number import (
    ResolveAgentByNumberQuery,
)
from src.domain.errors.routing import CallRoutingError
from src.domain.value_objects.phone import E164Number, InvalidPhoneNumberError
from src.infrastructure.configs import configure_logging
from src.infrastructure.db.session import async_session_factory, engine
from src.infrastructure.dependencies import (
    build_list_agent_bottlenecks,
    build_list_business_bottlenecks,
    build_resolve_agent_by_number,
)

MAX_LIMIT = 200


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--number", required=True, help="Agent's number, E.164")
    parser.add_argument("--limit", type=int, default=50)
    parser.add_argument("--offset", type=int, default=0)
    parser.add_argument(
        "--business",
        action="store_true",
        help="Show the business-wide view -- exactly what a live call retrieves",
    )
    return parser.parse_args()


async def main() -> None:
    configure_logging()
    args = parse_args()

    # Postgres rejects a negative LIMIT or OFFSET, which would otherwise
    # surface as a raw driver traceback.
    limit = max(1, min(args.limit, MAX_LIMIT))
    offset = max(0, args.offset)

    try:
        number = E164Number.parse(args.number)
    except InvalidPhoneNumberError as exc:
        raise SystemExit(f"error: {exc}") from None

    try:
        async with async_session_factory() as session:
            try:
                resolved = await build_resolve_agent_by_number(session).execute(
                    ResolveAgentByNumberQuery(number)
                )
            except CallRoutingError as exc:
                raise SystemExit(
                    f"error: {exc} Run src.cli.register_agent first."
                ) from None
            agent_id = resolved.agent.id

            business_id = None
            if args.business:
                business_id = resolved.business_id
                reason = resolved.no_business_reason
                if reason is not None:
                    # No branching in the query path: the scope's own fallback
                    # already narrows this to the agent's own cases.
                    print(f"note: {reason} Showing its own cases only.")
                bottlenecks = await build_list_business_bottlenecks(session).execute(
                    ListBusinessBottlenecksQuery(
                        business_id=business_id,
                        agent_id=agent_id,
                        limit=limit,
                        offset=offset,
                    )
                )
            else:
                bottlenecks = await build_list_agent_bottlenecks(session).execute(
                    ListAgentBottlenecksQuery(
                        agent_id=agent_id,
                        limit=limit,
                        offset=offset,
                    )
                )

        print(f"agent {agent_id} on {number}  business {business_id or '-'}")
        if not bottlenecks:
            print("nothing learned yet")
            return

        for index, bottleneck in enumerate(bottlenecks, start=1):
            when = (
                bottleneck.occurred_at.date().isoformat()
                if bottleneck.occurred_at
                else "-"
            )
            problem = " ".join(bottleneck.problem.split())
            resolution = " ".join(bottleneck.resolution.split())
            print(f"#{index}  {when}  {problem} -> {resolution}")
    finally:
        await engine.dispose()


if __name__ == "__main__":
    # Ctrl-C is how you hang up; it is not a crash.
    with contextlib.suppress(KeyboardInterrupt):
        asyncio.run(main())
