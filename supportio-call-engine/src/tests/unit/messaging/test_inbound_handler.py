"""The controller for the portal's messages, with storage faked out."""

import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

import pytest

from src.application.handlers.messages.inbound_handler import (
    InboundMessageHandler,
    InboundUseCases,
)
from src.application.use_cases.deactivate_agent import DeactivateAgentUseCase
from src.application.use_cases.upsert_agent_from_business import (
    UpsertAgentFromBusinessUseCase,
)
from src.infrastructure.messaging.contract import UnreadableMessageError
from src.tests.fakes import FakeAgentRepository, FakePhoneNumberRepository
from src.tests.fakes.clock import FixedClock
from src.tests.fakes.log_context import RecordingLogContext
from src.tests.fakes.services import agent_service, phone_number_service

EXAMPLES = Path("src/infrastructure/messaging/contract/examples")


def example(name: str) -> dict:
    return json.loads((EXAMPLES / f"{name}.json").read_text())


class World:
    """The handler over fakes, counting the units of work it opened."""

    def __init__(self) -> None:
        clock = FixedClock()
        self.agents = FakeAgentRepository()
        numbers = FakePhoneNumberRepository()
        self.use_cases = InboundUseCases(
            upsert=UpsertAgentFromBusinessUseCase(
                agent_service(self.agents, clock),
                phone_number_service(numbers, clock),
                RecordingLogContext(),
            ),
            deactivate=DeactivateAgentUseCase(
                agent_service(self.agents, clock),
                phone_number_service(numbers, clock),
                RecordingLogContext(),
            ),
        )
        self.units = 0
        self.handle = InboundMessageHandler(self._unit_of_work)

    @asynccontextmanager
    async def _unit_of_work(self) -> AsyncIterator[InboundUseCases]:
        self.units += 1
        yield self.use_cases


async def test_applies_an_upserted_agent():
    world = World()
    message = example("agent.upserted")

    await world.handle(json.dumps(message))

    [agent] = world.agents.agents.values()
    assert agent.vapi_assistant_id == message["payload"]["vapi_assistant_id"]
    assert agent.accepts_webhook_secret(
        message["payload"]["webhook_secret"], agent.created_at
    )


async def test_a_redelivery_changes_nothing():
    world = World()
    body = json.dumps(example("agent.upserted"))
    await world.handle(body)

    await world.handle(body)

    assert len(world.agents.agents) == 1


async def test_applies_a_deleted_agent():
    world = World()
    await world.handle(json.dumps(example("agent.upserted")))

    await world.handle(json.dumps(example("agent.deleted")))

    [agent] = world.agents.agents.values()
    assert not agent.is_active


def broken(change) -> str:
    message = example("agent.upserted")
    change(message)
    return json.dumps(message)


@pytest.mark.parametrize(
    "body",
    [
        "not json",
        broken(lambda m: m.update(type="agent.renamed")),
        broken(lambda m: m["payload"].update(colour="blue")),
        broken(lambda m: m["payload"].update(business_id="Not A Slug!")),
        broken(lambda m: m["payload"]["phone_numbers"][0].update(number="12345")),
    ],
)
async def test_refuses_a_message_it_can_never_apply(body: str):
    world = World()

    with pytest.raises(UnreadableMessageError):
        await world.handle(body)

    # Refused before any transaction was opened.
    assert world.units == 0


async def test_a_refusal_never_names_a_value():
    world = World()
    message = example("agent.upserted")
    message["payload"]["business_id"] = "Not A Slug!"

    with pytest.raises(UnreadableMessageError) as error:
        await world.handle(json.dumps(message))

    assert "Not A Slug!" not in str(error.value)
    assert message["payload"]["webhook_secret"] not in str(error.value)
