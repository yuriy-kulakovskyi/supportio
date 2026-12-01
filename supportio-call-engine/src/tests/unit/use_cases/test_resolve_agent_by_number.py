import uuid

import pytest

from src.application.use_cases.resolve_agent_by_number import (
    ResolveAgentByNumberQuery,
    ResolveAgentByNumberUseCase,
)
from src.domain.entities.agent import Agent
from src.domain.entities.phone_number import PhoneNumber
from src.domain.errors.routing import (
    AgentInactiveError,
    AgentNotFoundError,
    PhoneNumberNotFoundError,
    PhoneNumberNotRoutableError,
)
from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.phone import E164Number
from src.tests.fakes import FakeAgentRepository, FakePhoneNumberRepository
from src.tests.fakes.clock import NOW
from src.tests.fakes.services import agent_service, call_routing_service

NUMBER = E164Number("+380671234567")
ACME = BusinessSlug("acme")


def make_use_case(
    agent: Agent | None, number: PhoneNumber | None
) -> ResolveAgentByNumberUseCase:
    agents = FakeAgentRepository([agent] if agent else [])
    numbers = FakePhoneNumberRepository([number] if number else [])
    return ResolveAgentByNumberUseCase(
        call_routing_service(numbers, agents), agent_service(agents)
    )


def number_for(agent_id: uuid.UUID | None, is_active: bool = True) -> PhoneNumber:
    return PhoneNumber(
        created_at=NOW, number=NUMBER, agent_id=agent_id, is_active=is_active
    )


async def test_resolves_the_agent_and_its_business():
    agent = Agent(created_at=NOW, name="Bot", business_id=ACME)

    resolved = await make_use_case(agent, number_for(agent.id)).execute(
        ResolveAgentByNumberQuery(NUMBER)
    )

    assert (resolved.agent, resolved.business_id) == (agent, ACME)
    assert resolved.no_business_reason is None


async def test_an_agent_without_a_business_says_why():
    agent = Agent(created_at=NOW, name="Bot")

    resolved = await make_use_case(agent, number_for(agent.id)).execute(
        ResolveAgentByNumberQuery(NUMBER)
    )

    assert resolved.business_id is None
    assert resolved.no_business_reason == (
        f"Agent {agent.id} is not assigned to a business."
    )


async def test_unknown_number_raises():
    with pytest.raises(PhoneNumberNotFoundError):
        await make_use_case(None, None).execute(ResolveAgentByNumberQuery(NUMBER))


async def test_by_default_only_a_routable_agent_resolves():
    inactive = Agent(created_at=NOW, name="Bot", is_active=False)
    agent = Agent(created_at=NOW, name="Bot")

    with pytest.raises(AgentInactiveError):
        await make_use_case(inactive, number_for(inactive.id)).execute(
            ResolveAgentByNumberQuery(NUMBER)
        )
    with pytest.raises(PhoneNumberNotRoutableError):
        await make_use_case(agent, number_for(agent.id, is_active=False)).execute(
            ResolveAgentByNumberQuery(NUMBER)
        )


async def test_without_routability_an_inactive_number_and_agent_still_resolve():
    agent = Agent(created_at=NOW, name="Bot", is_active=False)

    resolved = await make_use_case(agent, number_for(agent.id, False)).execute(
        ResolveAgentByNumberQuery(NUMBER, require_routable=False)
    )

    assert resolved.agent == agent


async def test_without_routability_a_number_with_no_agent_still_raises():
    with pytest.raises(PhoneNumberNotRoutableError):
        await make_use_case(None, number_for(None)).execute(
            ResolveAgentByNumberQuery(NUMBER, require_routable=False)
        )


async def test_without_routability_a_missing_agent_raises():
    with pytest.raises(AgentNotFoundError):
        await make_use_case(None, number_for(uuid.uuid4())).execute(
            ResolveAgentByNumberQuery(NUMBER, require_routable=False)
        )
