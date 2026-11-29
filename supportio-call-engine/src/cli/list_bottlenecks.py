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

from src.application.services.call_routing_service import CallRoutingService
from src.application.use_cases.list_agent_bottlenecks import (
    ListAgentBottlenecksQuery,
    ListAgentBottlenecksUseCase,
)
from src.application.use_cases.list_business_bottlenecks import (
    ListBusinessBottlenecksQuery,
    ListBusinessBottlenecksUseCase,
)
from src.domain.value_objects.phone import E164Number, InvalidPhoneNumberError
from src.infrastructure.db.repositories import (
    SqlAlchemyAgentRepository,
    SqlAlchemyBottleneckRepository,
    SqlAlchemyPhoneNumberRepository,
)
from src.infrastructure.db.session import async_session_factory, engine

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
            routing = CallRoutingService(
                SqlAlchemyPhoneNumberRepository(session),
                SqlAlchemyAgentRepository(session),
            )
            agent_id = await routing.resolve_agent_id(number)
            if agent_id is None:
                raise SystemExit(
                    f"error: {number} is not routed to an agent. "
                    "Run src.cli.register_agent first."
                )

            business_id = None
            if args.business:
                business_id = await routing.resolve_business_id(agent_id)
                if business_id is None:
                    # No branching in the query path: the scope's own fallback
                    # already narrows this to the agent's own cases.
                    print(
                        "note: this agent has no business; "
                        "showing its own cases only"
                    )
                bottlenecks = await ListBusinessBottlenecksUseCase(
                    SqlAlchemyBottleneckRepository(session)
                ).execute(
                    ListBusinessBottlenecksQuery(
                        business_id=business_id,
                        agent_id=agent_id,
                        limit=limit,
                        offset=offset,
                    )
                )
            else:
                bottlenecks = await ListAgentBottlenecksUseCase(
                    SqlAlchemyBottleneckRepository(session)
                ).execute(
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
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        # Ctrl-C is how you hang up; it is not a crash.
        pass
