"""Load a text file into the knowledge base an agent answers from.

The chunks belong to the agent's business, so every agent of that business
answers from them. An agent without a business gets them to itself.

The file is split on blank lines; each paragraph becomes one chunk, and
paragraphs longer than --max-chars are split further on sentence ends.

    uv run python -m src.cli.ingest_knowledge \
        --number +380671234567 \
        --file faq.md

Re-running appends: pass --replace to swap out what is there instead -- the
whole business's knowledge, or the agent's own when it has no business.
"""

import argparse
import asyncio
import contextlib
import re
from pathlib import Path

from src.application.use_cases.ingest_knowledge import IngestKnowledgeCommand
from src.application.use_cases.resolve_agent_by_number import (
    ResolveAgentByNumberQuery,
)
from src.domain.errors.routing import CallRoutingError
from src.domain.value_objects.phone import E164Number, InvalidPhoneNumberError
from src.infrastructure.configs import configure_logging
from src.infrastructure.db.session import async_session_factory, engine
from src.infrastructure.dependencies import (
    build_ingest_knowledge,
    build_resolve_agent_by_number,
    get_embedding_provider,
)

SENTENCE_END = re.compile(r"(?<=[.!?])\s+")


def chunk_text(text: str, max_chars: int) -> list[str]:
    """Paragraphs, with over-long ones split on sentence boundaries."""
    chunks: list[str] = []

    for paragraph in re.split(r"\n\s*\n", text):
        paragraph = " ".join(paragraph.split())
        if not paragraph:
            continue
        if len(paragraph) <= max_chars:
            chunks.append(paragraph)
            continue

        current = ""
        for sentence in SENTENCE_END.split(paragraph):
            if current and len(current) + len(sentence) + 1 > max_chars:
                chunks.append(current)
                current = sentence
            else:
                current = f"{current} {sentence}".strip()
        if current:
            chunks.append(current)

    return chunks


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--number", required=True, help="Agent's number, E.164")
    parser.add_argument("--file", required=True, type=Path)
    parser.add_argument("--title", default=None)
    parser.add_argument("--max-chars", type=int, default=600)
    parser.add_argument(
        "--replace",
        action="store_true",
        help="Replace the business's knowledge (the agent's own without one)",
    )
    return parser.parse_args()


async def main() -> None:
    configure_logging()
    args = parse_args()

    try:
        number = E164Number.parse(args.number)
    except InvalidPhoneNumberError as exc:
        raise SystemExit(f"error: {exc}") from None

    if not args.file.is_file():
        raise SystemExit(f"error: no such file: {args.file}")

    chunks = chunk_text(args.file.read_text(encoding="utf-8"), args.max_chars)
    if not chunks:
        raise SystemExit(f"error: {args.file} has no text to ingest")

    try:
        async with async_session_factory() as session:
            # Any agent the number points at, live or not: knowledge is
            # usually loaded before an agent starts taking calls.
            try:
                resolved = await build_resolve_agent_by_number(session).execute(
                    ResolveAgentByNumberQuery(number, require_routable=False)
                )
            except CallRoutingError:
                raise SystemExit(
                    f"error: {number} is not registered to an agent. "
                    "Run src.cli.register_agent first."
                ) from None
            agent_id = resolved.agent.id
            business_id = resolved.business_id

            provider = get_embedding_provider()
            print(f"loading {provider.model} ...")
            await provider.warmup()

            print(f"embedding {len(chunks)} chunks ...")
            stored = await build_ingest_knowledge(session).execute(
                IngestKnowledgeCommand(
                    agent_id=agent_id,
                    business_id=business_id,
                    chunks=chunks,
                    title=args.title or args.file.stem,
                    source=str(args.file),
                    replace=args.replace,
                )
            )
            await session.commit()

        owner = f"business {business_id}" if business_id else f"agent {agent_id}"
        print(f"stored {len(stored)} chunks for {owner}")
        for chunk in stored[:3]:
            print(f"  [{chunk.chunk_index}] {chunk.content[:70]}")
        if len(stored) > 3:
            print(f"  ... and {len(stored) - 3} more")
    finally:
        await engine.dispose()


if __name__ == "__main__":
    # Ctrl-C is how you hang up; it is not a crash.
    with contextlib.suppress(KeyboardInterrupt):
        asyncio.run(main())
