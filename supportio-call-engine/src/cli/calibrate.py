"""Measure where the similarity floor should sit for a real knowledge base.

Feed it questions your knowledge base SHOULD answer and questions it should
NOT (greetings, small talk, general trivia), in the languages your callers
actually use. It reports the two score ranges and whether a single floor can
separate them.

    uv run python -m src.cli.calibrate \
        --number +380671234567 --on on_topic.txt --off off_topic.txt

One question per line. Update DEFAULT_MIN_SIMILARITY in
src/application/use_cases/search_knowledge.py with what this suggests.
"""

import argparse
import asyncio
from pathlib import Path

from src.application.services.call_routing_service import CallRoutingService
from src.domain.value_objects.phone import E164Number, InvalidPhoneNumberError
from src.infrastructure.db.repositories import (
    SqlAlchemyAgentRepository,
    SqlAlchemyKnowledgeRepository,
    SqlAlchemyPhoneNumberRepository,
)
from src.infrastructure.db.session import async_session_factory, engine
from src.infrastructure.dependencies import get_embedding_provider


def read_questions(path: Path) -> list[str]:
    if not path.is_file():
        raise SystemExit(f"error: no such file: {path}")
    lines = [line.strip() for line in path.read_text(encoding="utf-8").splitlines()]
    questions = [line for line in lines if line and not line.startswith("#")]
    if not questions:
        raise SystemExit(f"error: {path} has no questions")
    return questions


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--number", required=True, help="Agent's number, E.164")
    parser.add_argument(
        "--on", required=True, type=Path, help="Questions it SHOULD answer"
    )
    parser.add_argument(
        "--off", required=True, type=Path, help="Questions it should NOT"
    )
    return parser.parse_args()


async def main() -> None:
    args = parse_args()

    try:
        number = E164Number.parse(args.number)
    except InvalidPhoneNumberError as exc:
        raise SystemExit(f"error: {exc}") from None

    on_topic = read_questions(args.on)
    off_topic = read_questions(args.off)

    provider = get_embedding_provider()
    print(f"loading {provider.model} ...")
    await provider.warmup()

    try:
        async with async_session_factory() as session:
            agent_id = await CallRoutingService(
                SqlAlchemyPhoneNumberRepository(session),
                SqlAlchemyAgentRepository(session),
            ).resolve_agent_id(number)
            if agent_id is None:
                raise SystemExit(f"error: {number} is not routed to an agent.")

            repository = SqlAlchemyKnowledgeRepository(session)

            async def top_score(question: str) -> float:
                embedding = await provider.embed_query(question)
                matches = await repository.search(agent_id, embedding, limit=1)
                return matches[0].similarity if matches else 0.0

            scored = {
                "SHOULD ANSWER": [(q, await top_score(q)) for q in on_topic],
                "SHOULD NOT": [(q, await top_score(q)) for q in off_topic],
            }
    finally:
        await engine.dispose()

    for label, rows in scored.items():
        print(f"\n--- {label} ---")
        for question, score in sorted(rows, key=lambda row: -row[1]):
            print(f"  {score:.3f}  {question}")

    lowest_on = min(score for _, score in scored["SHOULD ANSWER"])
    highest_off = max(score for _, score in scored["SHOULD NOT"])

    print(f"\nshould-answer, lowest   {lowest_on:.3f}")
    print(f"should-not,    highest  {highest_off:.3f}")

    if lowest_on > highest_off:
        suggested = round((lowest_on + highest_off) / 2, 3)
        print(f"\nSEPARABLE -- suggested DEFAULT_MIN_SIMILARITY = {suggested}")
        print(f"margin {lowest_on - highest_off:.3f} (under ~0.02 is fragile)")
    else:
        print(
            f"\nOVERLAP of {highest_off - lowest_on:.3f} -- no single floor works.\n"
            "Usually this means the knowledge base mixes languages: E5 scores\n"
            "same-language matches above same-topic ones. Try one language."
        )


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        # Ctrl-C is how you hang up; it is not a crash.
        pass
