"""Register an existing Vapi assistant and its phone number in this database.

The assistant itself stays in Vapi; this only stores the row the webhook
needs to answer "which agent owns the number that was dialled?".

    uv run python -m src.cli.register_agent \
        --name "Support Bot" \
        --assistant-id <vapi-assistant-id> \
        --number +380671234567 \
        --business-id acme

Re-running with the same assistant id or number updates the existing rows
instead of creating duplicates.

`--business-id` is how an agent joins the pool of resolved cases its business
shares. To set one on an agent that already exists, re-run this command with
the same --name/--assistant-id/--number plus --business-id. Omitting the flag
leaves whatever business the agent already has untouched.

`--webhook-secret` sets the secret Vapi must send with every webhook call for
this assistant (as `X-Vapi-Secret`, or `Authorization: Bearer ...`). Only its
hash is stored and it is never printed. Passing a different one later rotates
it: the old secret keeps working for an hour. `--external-id` records the
business service's id for the agent. Omitting either flag leaves the stored
value unchanged.
"""

import argparse
import asyncio
import contextlib

from src.application.use_cases.register_agent import RegisterAgentCommand
from src.domain.value_objects.business import (
    BusinessSlug,
    InvalidBusinessSlugError,
)
from src.domain.value_objects.phone import E164Number, InvalidPhoneNumberError
from src.infrastructure.configs import configure_logging
from src.infrastructure.db.session import async_session_factory, engine
from src.infrastructure.dependencies import build_register_agent


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--name", required=True, help="Label for the agent")
    parser.add_argument(
        "--assistant-id", required=True, help="Vapi assistant id this row mirrors"
    )
    parser.add_argument("--number", required=True, help="The Vapi/Twilio number, E.164")
    parser.add_argument(
        "--business-id",
        default=None,
        help="Business this agent belongs to (slug; omit to leave unchanged)",
    )
    parser.add_argument(
        "--system-prompt",
        default=None,
        help="Optional, informational (omit to leave unchanged)",
    )
    parser.add_argument(
        "--external-id",
        default=None,
        help="The business service's id for this agent (omit to leave unchanged)",
    )
    parser.add_argument(
        "--webhook-secret",
        default=None,
        help="Secret Vapi sends with each webhook call (omit to leave unchanged)",
    )
    parser.add_argument("--provider", default="vapi")
    return parser.parse_args()


async def main() -> None:
    configure_logging()
    args = parse_args()

    try:
        number = E164Number.parse(args.number)
    except InvalidPhoneNumberError as exc:
        raise SystemExit(f"error: {exc}") from None

    # Blank values are refused rather than read as "unset": neither can be
    # removed through this command, and an empty secret would match nothing.
    if args.external_id is not None and not args.external_id.strip():
        raise SystemExit("error: --external-id cannot be blank")
    if args.webhook_secret is not None and not args.webhook_secret.strip():
        raise SystemExit("error: --webhook-secret cannot be blank")

    # Deliberately asymmetric: a blank --business-id is an error, not a
    # request to unset. Unsetting a business is out of scope for this command.
    business_id = None
    if args.business_id is not None:
        try:
            business_id = BusinessSlug.parse(args.business_id)
        except InvalidBusinessSlugError as exc:
            raise SystemExit(f"error: {exc}") from None

    try:
        async with async_session_factory() as session:
            agent, phone_number = await build_register_agent(session).execute(
                RegisterAgentCommand(
                    name=args.name,
                    assistant_id=args.assistant_id,
                    number=number,
                    provider=args.provider,
                    system_prompt=args.system_prompt,
                    business_id=business_id,
                    external_id=args.external_id.strip() if args.external_id else None,
                    webhook_secret=args.webhook_secret,
                )
            )
            await session.commit()

        print(f"agent        {agent.id}  {agent.name}")
        print(f"assistant    {agent.vapi_assistant_id}")
        print(f"business     {agent.business_id or '-'}")
        print(f"external id  {agent.external_id or '-'}")
        # Whether one is set, never the value.
        print(f"secret       {'set' if agent.webhook_secret_hash else 'NOT SET'}")
        print(f"number       {phone_number.number}  -> agent {phone_number.agent_id}")
        print(f"routable     {phone_number.is_routable()}")
    finally:
        await engine.dispose()


if __name__ == "__main__":
    # Ctrl-C is how you hang up; it is not a crash.
    with contextlib.suppress(KeyboardInterrupt):
        asyncio.run(main())
