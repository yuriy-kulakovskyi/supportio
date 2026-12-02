"""Ask an agent questions from the terminal, the way Vapi would.

Goes through the exact path a real call takes -- dialled number, agent
routing, tool dispatch, vector search -- so what you see here is what the
voice agent would be told.

    uv run python -m src.cli.ask --number +380671234567

    > how long does a refund take
    Refund requests are processed within five business days.
      0.861  [0] Refund requests are processed within five business days...

Scores are shown so you can see why something did or did not match.
Pass a question with --query to run once and exit instead of looping.
"""

import argparse
import asyncio
import contextlib

from src.application.tools.search_call_history_tool import (
    TOOL_NAME as HISTORY_TOOL,
)
from src.application.tools.search_knowledge_tool import (
    TOOL_NAME as KNOWLEDGE_TOOL,
)
from src.application.tools.search_resolved_cases_tool import (
    TOOL_NAME as RESOLVED_TOOL,
)
from src.application.use_cases.handle_tool_calls import (
    HandleToolCallsCommand,
    ToolCallCommand,
)
from src.application.use_cases.resolve_agent_by_number import (
    ResolveAgentByNumberQuery,
)
from src.application.use_cases.search_knowledge import (
    DEFAULT_MIN_SIMILARITY,
    SearchKnowledgeQuery,
)
from src.domain.errors.routing import CallRoutingError
from src.domain.value_objects.phone import E164Number, InvalidPhoneNumberError
from src.infrastructure.configs import configure_logging
from src.infrastructure.db.session import async_session_factory, engine
from src.infrastructure.dependencies import (
    build_handle_tool_calls,
    build_resolve_agent_by_number,
    build_search_knowledge,
    get_embedding_provider,
)

PROMPT = "\n> "


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--number", required=True, help="Agent's number, E.164")
    parser.add_argument("--query", default=None, help="Ask once and exit")
    parser.add_argument(
        "--caller", default=None, help="Number the caller rings FROM, E.164"
    )
    parser.add_argument(
        "--tool",
        choices=[KNOWLEDGE_TOOL, HISTORY_TOOL, RESOLVED_TOOL],
        default=KNOWLEDGE_TOOL,
        help="Which tool to exercise",
    )
    parser.add_argument("--limit", type=int, default=3)
    parser.add_argument(
        "--show-all",
        action="store_true",
        help="Also show matches rejected by the similarity floor",
    )
    return parser.parse_args()


async def main() -> None:
    configure_logging()
    args = parse_args()

    try:
        number = E164Number.parse(args.number)
    except InvalidPhoneNumberError as exc:
        raise SystemExit(f"error: {exc}") from None

    provider = get_embedding_provider()
    print(f"loading {provider.model} ...")
    await provider.warmup()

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
            business_id = resolved.business_id

            use_case = build_handle_tool_calls(session, tool_limit=args.limit)
            search = build_search_knowledge(session)

            print(f"agent {agent_id} on {number}  tool={args.tool}")
            if args.caller:
                print(f"calling from {args.caller}")
            if args.query:
                await ask(
                    use_case, search, agent_id, business_id, number, args.query, args
                )
                return

            print("Ask a question, or Ctrl-C to quit.")
            while True:
                try:
                    # A one-person REPL: nothing else runs while it waits for input.
                    question = input(PROMPT).strip()  # noqa: ASYNC250
                except EOFError, KeyboardInterrupt:
                    print()
                    return
                if question:
                    await ask(
                        use_case,
                        search,
                        agent_id,
                        business_id,
                        number,
                        question,
                        args,
                    )
    finally:
        await engine.dispose()


async def ask(use_case, search, agent_id, business_id, number, question, args) -> None:
    outcome = (
        await use_case.execute(
            HandleToolCallsCommand(
                dialled_number=str(number),
                caller_number=args.caller,
                tool_calls=[
                    ToolCallCommand(
                        call_id="cli",
                        tool_name=args.tool,
                        arguments={"query": question},
                    )
                ],
            )
        )
    )[0]

    print(outcome.error if outcome.error else outcome.result)

    # Why it answered that way (knowledge tool only).
    if args.tool != KNOWLEDGE_TOOL:
        return
    scored = await search.execute(
        SearchKnowledgeQuery(
            agent_id=agent_id,
            business_id=business_id,
            query=question,
            limit=args.limit,
            min_similarity=0.0 if args.show_all else DEFAULT_MIN_SIMILARITY,
        )
    )
    for match in scored:
        kept = "  " if match.similarity >= DEFAULT_MIN_SIMILARITY else "x "
        content = " ".join(match.knowledge.content.split())
        print(f"  {kept}{match.similarity:.3f}  {content[:72]}")
    if not scored:
        print(f"  (nothing above the {DEFAULT_MIN_SIMILARITY} floor)")


if __name__ == "__main__":
    # Ctrl-C is how you hang up; it is not a crash.
    with contextlib.suppress(KeyboardInterrupt):
        asyncio.run(main())
