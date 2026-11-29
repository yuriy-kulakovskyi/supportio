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
"""

import argparse
import asyncio

from src.application.use_cases.register_agent import (
    RegisterAgentCommand,
    RegisterAgentUseCase,
)
from src.domain.value_objects.business import (
    BusinessSlug,
    InvalidBusinessSlugError,
)
from src.domain.value_objects.phone import E164Number, InvalidPhoneNumberError
from src.infrastructure.db.repositories import (
    SqlAlchemyAgentRepository,
    SqlAlchemyPhoneNumberRepository,
)
from src.infrastructure.db.session import async_session_factory, engine


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--name", required=True, help="Label for the agent")
    parser.add_argument(
        "--assistant-id", required=True, help="Vapi assistant id this row mirrors"
    )
    parser.add_argument(
        "--number", required=True, help="The Vapi/Twilio number, E.164"
    )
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
    parser.add_argument("--provider", default="vapi")
    return parser.parse_args()


async def main() -> None:
    args = parse_args()

    try:
        number = E164Number.parse(args.number)
    except InvalidPhoneNumberError as exc:
        raise SystemExit(f"error: {exc}") from None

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
            register_agent = RegisterAgentUseCase(
                SqlAlchemyAgentRepository(session),
                SqlAlchemyPhoneNumberRepository(session),
            )
            agent, phone_number = await register_agent.execute(
                RegisterAgentCommand(
                    name=args.name,
                    assistant_id=args.assistant_id,
                    number=number,
                    provider=args.provider,
                    system_prompt=args.system_prompt,
                    business_id=business_id,
                )
            )
            await session.commit()

        print(f"agent        {agent.id}  {agent.name}")
        print(f"assistant    {agent.vapi_assistant_id}")
        print(f"business     {agent.business_id or '-'}")
        print(f"number       {phone_number.number}  -> agent {phone_number.agent_id}")
        print(f"routable     {phone_number.is_routable()}")
    finally:
        await engine.dispose()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        # Ctrl-C is how you hang up; it is not a crash.
        pass
