"""Sync a real Vapi assistant to the local database.

Fetches assistant metadata from Vapi API, stores it locally, and clears test data.
Deactivates all other assistants and deletes their call records.

    uv run python -m src.cli.sync_vapi_assistant \
        --vapi-id <vapi-assistant-id> \
        --business-id acme
"""

import argparse
import asyncio
import uuid

import httpx

from config import settings
from src.domain.entities.agent import Agent
from src.domain.entities.phone_number import PhoneNumber
from src.domain.repositories.agent_repository import AgentRepository
from src.domain.repositories.bottleneck_repository import BottleneckRepository
from src.domain.repositories.call_repository import CallRepository
from src.domain.repositories.phone_number_repository import PhoneNumberRepository
from src.domain.value_objects.business import (
    BusinessSlug,
    InvalidBusinessSlugError,
)
from src.domain.value_objects.phone import E164Number, InvalidPhoneNumberError
from src.infrastructure.db.repositories import (
    SqlAlchemyAgentRepository,
    SqlAlchemyBottleneckRepository,
    SqlAlchemyCallRepository,
    SqlAlchemyPhoneNumberRepository,
)
from src.infrastructure.db.session import async_session_factory, engine


VAPI_API_URL = "https://api.vapi.ai"


async def fetch_from_vapi(vapi_id: str) -> tuple[dict, list[dict]]:
    """The assistant, and every phone number in the Vapi org.

    Vapi does not embed numbers in the assistant; each number points at its
    assistant through `assistantId`.
    """
    headers = {"Authorization": f"Bearer {settings.vapi_api_key}"}
    async with httpx.AsyncClient(
        base_url=VAPI_API_URL, headers=headers, timeout=30.0
    ) as client:
        assistant = await client.get(f"/assistant/{vapi_id}")
        assistant.raise_for_status()
        numbers = await client.get("/phone-number")
        numbers.raise_for_status()
        return assistant.json(), numbers.json()


def _system_prompt(model: dict) -> str:
    return "\n\n".join(
        message.get("content", "")
        for message in model.get("messages", [])
        if message.get("role") == "system"
    ).strip()


async def sync(
    agents: AgentRepository,
    calls: CallRepository,
    phone_numbers: PhoneNumberRepository,
    bottlenecks: BottleneckRepository,
    *,
    vapi_id: str,
    name: str | None,
    business_id: BusinessSlug | None = None,
) -> tuple[Agent, PhoneNumber]:
    """Sync Vapi assistant, deactivate others, and clear their calls."""
    assistant, vapi_numbers = await fetch_from_vapi(vapi_id)

    vapi_number = next(
        (item for item in vapi_numbers if item.get("assistantId") == vapi_id),
        None,
    )
    if vapi_number is None or not vapi_number.get("number"):
        raise ValueError(f"No Vapi phone number is assigned to assistant {vapi_id}")
    try:
        number = E164Number.parse(vapi_number["number"])
    except InvalidPhoneNumberError as exc:
        raise ValueError(f"Invalid phone number from Vapi: {vapi_number['number']}") from exc

    existing = await agents.get_by_vapi_assistant_id(vapi_id)
    defaults = Agent(name="")
    model = assistant.get("model") or {}
    voice = assistant.get("voice") or {}
    transcriber = assistant.get("transcriber") or {}

    agent = Agent(
        id=existing.id if existing else uuid.uuid4(),
        name=name or assistant.get("name") or vapi_id,
        vapi_assistant_id=vapi_id,
        system_prompt=_system_prompt(model),
        greeting=assistant.get("firstMessage"),
        llm_model=model.get("model") or defaults.llm_model,
        temperature=model.get("temperature") if model.get("temperature") is not None else defaults.temperature,
        voice=voice.get("voiceId"),
        language=transcriber.get("language") or defaults.language,
        max_call_duration=assistant.get("maxDurationSeconds")
        or defaults.max_call_duration,
        business_id=business_id
        if business_id is not None
        else (existing.business_id if existing else None),
        is_active=True,
    )
    agent = await agents.save(agent)

    existing_number = await phone_numbers.get_by_number(number)
    phone_number = await phone_numbers.save(
        PhoneNumber(
            id=existing_number.id if existing_number else uuid.uuid4(),
            number=number,
            provider="vapi",
            provider_sid=vapi_number.get("id"),
            agent_id=agent.id,
        )
    )

    # Get all agents and deactivate/delete calls for others
    all_agents = await agents.list_all()
    for other_agent in all_agents:
        if other_agent.id != agent.id:
            # Delete all calls for this agent
            deleted_count = await calls.delete_by_agent_id(other_agent.id)
            print(f"  Deleted {deleted_count} call(s) for agent {other_agent.id}")
            # Resolved cases are shared per business, so a test agent's
            # learning would otherwise leak into the synced agent's answers.
            await bottlenecks.delete_for_agent(other_agent.id)

            # Deactivate the agent
            other_agent.deactivate()
            await agents.save(other_agent)
            print(f"  Deactivated agent {other_agent.id} ({other_agent.name})")

    return agent, phone_number


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--vapi-id", required=True, help="Vapi assistant ID to sync"
    )
    parser.add_argument(
        "--name", default=None, help="Display name (defaults to the Vapi name)"
    )
    parser.add_argument(
        "--business-id",
        default=None,
        help="Business this agent belongs to (slug)",
    )
    return parser.parse_args()


async def main() -> None:
    args = parse_args()

    business_id = None
    if args.business_id is not None:
        try:
            business_id = BusinessSlug.parse(args.business_id)
        except InvalidBusinessSlugError as exc:
            raise SystemExit(f"error: {exc}") from None

    try:
        print(f"Fetching assistant {args.vapi_id} from Vapi...")
        async with async_session_factory() as session:
            agent, phone_number = await sync(
                SqlAlchemyAgentRepository(session),
                SqlAlchemyCallRepository(session),
                SqlAlchemyPhoneNumberRepository(session),
                SqlAlchemyBottleneckRepository(session),
                vapi_id=args.vapi_id,
                name=args.name,
                business_id=business_id,
            )
            await session.commit()

        print(f"\nSync complete:")
        print(f"  agent        {agent.id}")
        print(f"  name         {agent.name}")
        print(f"  assistant    {agent.vapi_assistant_id}")
        print(f"  number       {phone_number.number}")
        print(f"  business     {agent.business_id or '-'}")
        print(f"  active       {agent.is_active}")
    except httpx.HTTPError as exc:
        raise SystemExit(f"error fetching from Vapi: {exc}") from None
    except Exception as exc:
        raise SystemExit(f"error: {exc}") from None
    finally:
        await engine.dispose()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
