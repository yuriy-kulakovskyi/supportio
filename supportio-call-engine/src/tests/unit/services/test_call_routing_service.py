import uuid

import pytest

from src.application.services.call_routing_service import CallRoutingService
from src.domain.entities.agent import Agent
from src.domain.entities.phone_number import PhoneNumber
from src.domain.errors.routing import (
    AgentInactiveError,
    AgentNotFoundError,
    BusinessNotAssignedError,
    PhoneNumberNotFoundError,
    PhoneNumberNotRoutableError,
)
from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.phone import E164Number
from src.tests.fakes import NOW, FakeAgentRepository, FakePhoneNumberRepository

DIALLED = E164Number("+380671234567")
ACME = BusinessSlug("acme")


def make_service(
    agent: Agent | None = None, number: PhoneNumber | None = None
) -> CallRoutingService:
    return CallRoutingService(
        FakePhoneNumberRepository([number] if number else []),
        FakeAgentRepository([agent] if agent else []),
    )


def routed(agent_id: uuid.UUID, is_active: bool = True) -> PhoneNumber:
    return PhoneNumber(
        created_at=NOW, number=DIALLED, agent_id=agent_id, is_active=is_active
    )


async def test_resolves_the_agent_assigned_to_the_number():
    agent = Agent(created_at=NOW, name="Bot")

    assert (
        await make_service(agent, routed(agent.id)).resolve_agent_id(DIALLED)
        == agent.id
    )


async def test_unknown_number_raises_with_a_masked_number():
    with pytest.raises(PhoneNumberNotFoundError) as exc:
        await make_service().resolve_agent_id(DIALLED)

    assert "is not registered" in str(exc.value)
    assert DIALLED.value not in str(exc.value)


@pytest.mark.parametrize(
    "number_active, agent_id", [(False, uuid.uuid4()), (True, None)]
)
async def test_inactive_or_unassigned_number_raises(number_active, agent_id):
    number = PhoneNumber(
        created_at=NOW, number=DIALLED, agent_id=agent_id, is_active=number_active
    )

    with pytest.raises(PhoneNumberNotRoutableError):
        await make_service(number=number).resolve_agent_id(DIALLED)


async def test_number_pointing_at_a_missing_agent_raises():
    agent_id = uuid.uuid4()

    with pytest.raises(AgentNotFoundError, match=str(agent_id)):
        await make_service(number=routed(agent_id)).resolve_agent_id(DIALLED)


async def test_inactive_agent_raises():
    agent = Agent(created_at=NOW, name="Bot", is_active=False)

    with pytest.raises(AgentInactiveError, match="is inactive"):
        await make_service(agent, routed(agent.id)).resolve_agent_id(DIALLED)


async def test_resolves_the_agent_business():
    agent = Agent(created_at=NOW, name="Bot", business_id=ACME)

    assert await make_service(agent).resolve_business_id(agent.id) == ACME


async def test_agent_without_a_business_raises():
    agent = Agent(created_at=NOW, name="Bot")

    with pytest.raises(BusinessNotAssignedError, match="not assigned to a business"):
        await make_service(agent).resolve_business_id(agent.id)


async def test_business_of_a_missing_agent_raises():
    with pytest.raises(AgentNotFoundError):
        await make_service().resolve_business_id(uuid.uuid4())


async def test_registered_agent_ignores_whether_the_number_or_agent_is_active():
    agent = Agent(created_at=NOW, name="Bot", is_active=False)

    service = make_service(agent, routed(agent.id, is_active=False))

    assert await service.registered_agent_id(DIALLED) == agent.id


async def test_registered_agent_of_an_unknown_number_raises():
    with pytest.raises(PhoneNumberNotFoundError):
        await make_service().registered_agent_id(DIALLED)


async def test_registered_agent_of_an_unassigned_number_raises():
    number = PhoneNumber(created_at=NOW, number=DIALLED, agent_id=None)

    with pytest.raises(PhoneNumberNotRoutableError):
        await make_service(number=number).registered_agent_id(DIALLED)
