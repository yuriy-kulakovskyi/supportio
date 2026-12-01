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
import contextlib
import json
import uuid
from datetime import UTC, datetime

from src.application.use_cases.handle_tool_calls import (
    HandleToolCallsCommand,
    ToolCallCommand,
)
from src.application.use_cases.record_end_of_call import RecordEndOfCallCommand
from src.application.use_cases.resolve_agent_by_number import (
    ResolveAgentByNumberQuery,
)
from src.config import settings
from src.domain.entities.agent import Agent
from src.domain.errors.routing import CallRoutingError
from src.domain.value_objects.phone import E164Number, InvalidPhoneNumberError
from src.infrastructure.configs import configure_logging
from src.infrastructure.db.session import async_session_factory, engine
from src.infrastructure.dependencies import (
    build_handle_tool_calls,
    build_record_end_of_call,
    build_resolve_agent_by_number,
    get_embedding_provider,
    get_llm_provider,
)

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
    configure_logging()
    args = parse_args()

    try:
        number = E164Number.parse(args.number)
    except InvalidPhoneNumberError as exc:
        raise SystemExit(f"error: {exc}") from None

    provider = get_embedding_provider()
    print(f"loading {provider.model} ...")
    await provider.warmup()

    # The one Groq client in this process, owned by the infrastructure
    # adapter: no second SDK object, no second read of the API key. The
    # end-of-call extraction below shares it.
    client = get_llm_provider().client

    try:
        async with async_session_factory() as session:
            # The business is resolved once, here, for the banner; recording
            # the call resolves it again exactly as the end-of-call webhook
            # does, so the two can never disagree on what is shared.
            try:
                resolved = await build_resolve_agent_by_number(session).execute(
                    ResolveAgentByNumberQuery(number)
                )
            except CallRoutingError as exc:
                raise SystemExit(f"error: {exc}") from None
            if resolved.no_business_reason is not None:
                print(
                    f"note: {resolved.no_business_reason} "
                    "Learning stays with this agent only."
                )
            # The persona the operator registered is the one the caller should
            # hear; without this the model picks a name of its own.
            agent = resolved.agent

            dispatcher = build_handle_tool_calls(session)

            print(
                f"agent {agent.id} on {number}, llm {args.model}, "
                f"business {resolved.business_id or '-'}"
            )
            print(f"caller {args.caller or 'withheld'}")
            print("Talk to the agent. Type /bye to hang up (or Ctrl-C once).\n")

            messages = [{"role": "system", "content": build_system_prompt(agent)}]
            started_at = datetime.now(UTC)
            while True:
                try:
                    # A one-person REPL: nothing else runs while it waits for input.
                    said = input("caller > ").strip()  # noqa: ASYNC250
                except EOFError, KeyboardInterrupt:
                    print("\n[call ended]")
                    break
                if said.lower() in HANGUP_WORDS:
                    print("[call ended]")
                    break
                if not said:
                    continue

                messages.append({"role": "user", "content": said})
                reply = await respond(client, args, dispatcher, number, messages)
                print(f"agent  > {reply}\n")

            # Hanging up is what persists the call, exactly as Vapi's
            # end-of-call-report does in production.
            await record_call(client, args, session, number, messages, started_at)
    finally:
        await engine.dispose()


async def record_call(client, args, session, number, messages, started_at) -> None:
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
    except KeyboardInterrupt, asyncio.CancelledError:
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

    # Recorded and learned from in one go, exactly as the end-of-call
    # webhook does: the call is saved first, and a failed extraction is
    # reported without costing the call.
    try:
        outcome = await build_record_end_of_call(session).execute(
            RecordEndOfCallCommand(
                vapi_call_id=f"cli_{uuid.uuid4().hex[:12]}",
                dialled_number=str(number),
                caller_number=str(caller) if caller else None,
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

    call = outcome.call
    if call is None:
        # Only if the number stopped routing to the agent mid-conversation.
        print(f"[FAILED to record the call: {number} no longer routes to an agent]")
        return

    print(f"[recorded call {call.id}, recallable={call.is_recallable()}]")
    print(f"[remembered] {call.memory_text[:200]}")

    if not outcome.extraction_attempted:
        return
    print("[learning from the call ...]")
    if outcome.extraction_error is not None:
        print(f"[bottleneck extraction failed: {outcome.extraction_error}]")
        return

    print(f"[learned {len(outcome.learned)} resolved case(s)]")
    for bottleneck in outcome.learned:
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


async def respond(client, args, dispatcher, number, messages) -> str:
    """One turn: let the model answer, running any tools it asks for."""
    for _ in range(4):  # bounded: a model stuck in a tool loop should stop
        completion = await client.chat.completions.create(
            model=args.model,
            messages=messages,
            tools=dispatcher.tool_definitions(),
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
    # Ctrl-C is how you hang up; it is not a crash.
    with contextlib.suppress(KeyboardInterrupt):
        asyncio.run(main())
