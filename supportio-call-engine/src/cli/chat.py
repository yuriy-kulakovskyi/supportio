"""Talk to an agent the way a caller would, with a real LLM in the loop.

This is the closest local stand-in for a Vapi call: an LLM holds the
conversation, decides on its own whether a question needs a tool, and calls
the same tools over the same use cases a real call would.

Unlike `src.cli.ask`, which forces a tool call on every input, here small
talk is answered directly and the tools fire only when the model wants them.

    uv run python -m src.cli.chat --number +380671234567 \
        --caller +380509998877

Groq provides the LLM (Vapi does that part in production) through the same
`GroqLLMProvider` adapter the server uses; the knowledge, call-history and
resolved-case lookups stay local.
"""

import argparse
import asyncio
import json
import uuid
from datetime import UTC, datetime

from config import settings
from src.application.services.call_routing_service import CallRoutingService
from src.application.services.embedding_service import EmbeddingService
from src.application.tools.registry import ToolRegistry
from src.application.tools.search_call_history_tool import SearchCallHistoryTool
from src.application.tools.search_knowledge_tool import SearchKnowledgeTool
from src.application.tools.search_resolved_cases_tool import SearchResolvedCasesTool
from src.application.use_cases.extract_bottlenecks import (
    ExtractBottlenecksCommand,
    ExtractBottlenecksUseCase,
)
from src.application.use_cases.handle_tool_calls import (
    HandleToolCallsCommand,
    HandleToolCallsUseCase,
    ToolCallCommand,
)
from src.application.use_cases.record_call import (
    RecordCallCommand,
    RecordCallUseCase,
)
from src.application.use_cases.search_call_history import SearchCallHistoryUseCase
from src.application.use_cases.search_knowledge import SearchKnowledgeUseCase
from src.application.use_cases.search_resolved_cases import (
    SearchResolvedCasesUseCase,
)
from src.domain.entities.agent import Agent
from src.domain.value_objects.phone import E164Number, InvalidPhoneNumberError
from src.infrastructure.db.repositories import (
    SqlAlchemyAgentRepository,
    SqlAlchemyBottleneckRepository,
    SqlAlchemyCallRepository,
    SqlAlchemyKnowledgeRepository,
    SqlAlchemyPhoneNumberRepository,
)
from src.infrastructure.db.session import async_session_factory, engine
from src.infrastructure.dependencies import get_embedding_provider
from src.infrastructure.llm import GroqLLMProvider

# One place decides which model this project talks to.
DEFAULT_LLM = settings.llm_model

# Ending the call this way avoids racing Ctrl-C against the save below.
HANGUP_WORDS = {"/bye", "/hangup", "/quit", "/exit"}

SYSTEM_PROMPT = """You are a phone support agent for this company.

Answer greetings, small talk and general questions yourself, briefly and
naturally, in the caller's language. Only use a tool when you genuinely need
information you do not have.

Never invent company facts. If a tool reports nothing was found, say you
cannot confirm it and offer to follow up.

Keep replies short: this is a spoken phone call, not a chat window."""

IDENTITY_PROMPT = """Your name is {name}. Introduce yourself by that name if
the caller asks who they are speaking to, and never give a different one."""

SUMMARY_PROMPT = """Summarise this support call in two or three sentences,
for an agent who may speak to the same caller again.

Record what the caller wanted and any specifics they gave -- names, places,
order numbers, dates -- plus what was promised. Write it in the caller's own
language. State only what was actually said."""


def build_system_prompt(agent: Agent | None) -> str:
    """House rules, then who this agent is, then its own prompt if it has one.

    Production prompts live in Vapi; this is the local harness equivalent, so
    the persona an operator registered is the one the caller hears.
    """
    parts = [SYSTEM_PROMPT]
    if agent is None:
        return SYSTEM_PROMPT
    if agent.name:
        parts.append(IDENTITY_PROMPT.format(name=agent.name))
    if agent.system_prompt.strip():
        parts.append(agent.system_prompt.strip())
    return "\n\n".join(parts)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--number", required=True, help="Agent's number, E.164")
    parser.add_argument("--caller", default=None, help="Caller's number, E.164")
    parser.add_argument("--model", default=DEFAULT_LLM, help="Groq chat model")
    parser.add_argument(
        "--verbose", action="store_true", help="Show tool calls and results"
    )
    return parser.parse_args()


async def main() -> None:
    args = parse_args()

    try:
        number = E164Number.parse(args.number)
    except InvalidPhoneNumberError as exc:
        raise SystemExit(f"error: {exc}") from None

    provider = get_embedding_provider()
    print(f"loading {provider.model} ...")
    await provider.warmup()

    # The one Groq client in this process, owned by the infrastructure
    # adapter: no second SDK object, no second read of the API key.
    llm = GroqLLMProvider()
    client = llm.client

    try:
        async with async_session_factory() as session:
            routing = CallRoutingService(
                SqlAlchemyPhoneNumberRepository(session),
                SqlAlchemyAgentRepository(session),
            )
            agent_id = await routing.resolve_agent_id(number)
            if agent_id is None:
                raise SystemExit(f"error: {number} is not routed to an agent.")

            # Resolved once, here: the extraction below must not become a
            # second source of truth for which business this agent shares with.
            business_id = await routing.resolve_business_id(agent_id)

            # The persona the operator registered is the one the caller should
            # hear; without this the model picks a name of its own.
            agent = await SqlAlchemyAgentRepository(session).get(agent_id)

            embeddings = EmbeddingService(provider)
            registry = ToolRegistry(
                [
                    SearchKnowledgeTool(
                        SearchKnowledgeUseCase(
                            SqlAlchemyKnowledgeRepository(session), embeddings
                        )
                    ),
                    SearchCallHistoryTool(
                        SearchCallHistoryUseCase(
                            SqlAlchemyCallRepository(session), embeddings
                        )
                    ),
                    SearchResolvedCasesTool(
                        SearchResolvedCasesUseCase(
                            SqlAlchemyBottleneckRepository(session), embeddings
                        )
                    ),
                ]
            )
            dispatcher = HandleToolCallsUseCase(registry, routing)

            print(
                f"agent {agent_id} on {number}, llm {args.model}, "
                f"business {business_id or '-'}"
            )
            print(f"caller {args.caller or 'withheld'}")
            print("Talk to the agent. Type /bye to hang up (or Ctrl-C once).\n")

            messages = [
                {"role": "system", "content": build_system_prompt(agent)}
            ]
            started_at = datetime.now(UTC)
            while True:
                try:
                    said = input("caller > ").strip()
                except (EOFError, KeyboardInterrupt):
                    print("\n[call ended]")
                    break
                if said.lower() in HANGUP_WORDS:
                    print("[call ended]")
                    break
                if not said:
                    continue

                messages.append({"role": "user", "content": said})
                reply = await respond(
                    client, args, registry, dispatcher, number, messages
                )
                print(f"agent  > {reply}\n")

            # Hanging up is what persists the call, exactly as Vapi's
            # end-of-call-report does in production.
            await record_call(
                client,
                args,
                session,
                agent_id,
                business_id,
                messages,
                started_at,
                llm,
            )
    finally:
        await engine.dispose()


async def record_call(
    client, args, session, agent_id, business_id, messages, started_at, llm
) -> None:
    turns = [m for m in messages if m["role"] in ("user", "assistant")]
    spoken = [m for m in turns if m.get("content")]
    if not any(m["role"] == "user" for m in spoken):
        print("[nothing was said; not recorded]")
        return

    transcript = "\n".join(
        f"{'Caller' if m['role'] == 'user' else 'Agent'}: {m['content']}"
        for m in spoken
    )

    # The call is worth keeping even if summarising fails or is interrupted:
    # Call.memory_text falls back to the transcript.
    print("[recording call, please wait ...]")
    try:
        summary = await summarise(client, args.model, transcript)
    except (KeyboardInterrupt, asyncio.CancelledError):
        print("[summary interrupted; storing the transcript alone]")
        summary = None
    except Exception as exc:
        print(f"[summary failed ({exc}); storing the transcript alone]")
        summary = None

    caller = None
    if args.caller:
        try:
            caller = E164Number.parse(args.caller)
        except InvalidPhoneNumberError:
            print(f"[caller number {args.caller} is not E.164; stored without it]")

    use_case = RecordCallUseCase(
        SqlAlchemyCallRepository(session),
        EmbeddingService(get_embedding_provider()),
    )
    try:
        call = await use_case.execute(
            RecordCallCommand(
                agent_id=agent_id,
                vapi_call_id=f"cli_{uuid.uuid4().hex[:12]}",
                caller_number=caller,
                transcript=transcript,
                summary=summary,
                started_at=started_at,
                ended_at=datetime.now(UTC),
            )
        )
        await session.commit()
    except Exception as exc:
        print(f"[FAILED to record the call: {exc}]")
        return

    print(f"[recorded call {call.id}, recallable={call.is_recallable()}]")
    print(f"[remembered] {call.memory_text[:200]}")

    await learn_from_call(
        session, agent_id, business_id, call, transcript, summary, llm
    )


async def learn_from_call(
    session, agent_id, business_id, call, transcript, summary, llm
) -> None:
    """Extract what was resolved, exactly as the end-of-call webhook does.

    The call is already committed above, so nothing here can lose it; hanging
    up must not fail because the extraction did.
    """
    if not settings.bottleneck_extraction_enabled:
        return

    print("[learning from the call ...]")
    try:
        learned = await ExtractBottlenecksUseCase(
            SqlAlchemyBottleneckRepository(session),
            EmbeddingService(get_embedding_provider()),
            llm,
        ).execute(
            ExtractBottlenecksCommand(
                agent_id=agent_id,
                call_id=call.id,
                transcript=transcript,
                summary=summary,
                occurred_at=call.ended_at,
                business_id=business_id,
            )
        )
        await session.commit()
    except Exception as exc:
        print(f"[bottleneck extraction failed: {exc}]")
        return

    print(f"[learned {len(learned)} resolved case(s)]")
    for bottleneck in learned:
        print(f"  - {bottleneck.problem}")


async def summarise(client, model: str, transcript: str) -> str:
    completion = await client.chat.completions.create(
        model=model,
        messages=[
            {"role": "system", "content": SUMMARY_PROMPT},
            {"role": "user", "content": transcript},
        ],
        temperature=0.2,
    )
    return (completion.choices[0].message.content or "").strip()


async def respond(client, args, registry, dispatcher, number, messages) -> str:
    """One turn: let the model answer, running any tools it asks for."""
    for _ in range(4):  # bounded: a model stuck in a tool loop should stop
        completion = await client.chat.completions.create(
            model=args.model,
            messages=messages,
            tools=registry.definitions(),
            temperature=0.3,
        )
        choice = completion.choices[0].message

        if not choice.tool_calls:
            content = choice.content or "(no answer)"
            messages.append({"role": "assistant", "content": content})
            return content

        messages.append(
            {
                "role": "assistant",
                "content": choice.content or "",
                "tool_calls": [
                    {
                        "id": tc.id,
                        "type": "function",
                        "function": {
                            "name": tc.function.name,
                            "arguments": tc.function.arguments,
                        },
                    }
                    for tc in choice.tool_calls
                ],
            }
        )

        outcomes = await dispatcher.execute(
            HandleToolCallsCommand(
                dialled_number=str(number),
                caller_number=args.caller,
                tool_calls=[
                    ToolCallCommand(
                        call_id=tc.id,
                        tool_name=tc.function.name,
                        arguments=_arguments(tc.function.arguments),
                    )
                    for tc in choice.tool_calls
                ],
            )
        )

        by_id = {outcome.call_id: outcome for outcome in outcomes}
        for tool_call in choice.tool_calls:
            outcome = by_id[tool_call.id]
            text = outcome.error or outcome.result or ""
            if args.verbose:
                name = tool_call.function.name
                print(f"  [tool {name}] {tool_call.function.arguments}")
                print(f"  [result] {text[:100]}")
            messages.append(
                {
                    "role": "tool",
                    "tool_call_id": tool_call.id,
                    "content": text,
                }
            )

    return "(the model kept calling tools; giving up on this turn)"


def _arguments(raw: str | dict) -> dict:
    if isinstance(raw, dict):
        return raw
    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError:
        return {}
    return parsed if isinstance(parsed, dict) else {}


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        # Ctrl-C is how you hang up; it is not a crash.
        pass
