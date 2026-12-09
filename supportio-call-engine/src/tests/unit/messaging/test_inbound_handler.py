"""The handler for the portal's messages, with storage faked out."""

import json
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

import pytest

from src.application.handlers.messages.contract import UnreadableMessageError
from src.application.handlers.messages.inbound_handler import (
    InboundMessageHandler,
    InboundUseCases,
)
from src.application.services.chunking_service import ChunkingService
from src.application.services.knowledge_snapshot_service import (
    KnowledgeSnapshotService,
)
from src.application.use_cases.deactivate_agent import DeactivateAgentUseCase
from src.application.use_cases.delete_resolved_case import DeleteResolvedCaseUseCase
from src.application.use_cases.replace_business_knowledge import (
    ReplaceBusinessKnowledgeUseCase,
)
from src.application.use_cases.upsert_agent_from_business import (
    UpsertAgentFromBusinessUseCase,
)
from src.domain.entities.bottleneck import Bottleneck
from src.domain.value_objects.business import BusinessSlug
from src.tests.fakes import (
    FakeAgentRepository,
    FakeBottleneckRepository,
    FakeKnowledgeRepository,
    FakeKnowledgeSnapshotRepository,
    FakePhoneNumberRepository,
    embedding_at,
)
from src.tests.fakes.clock import NOW, FixedClock
from src.tests.fakes.document_store import FakeDocumentStore
from src.tests.fakes.locks import FakeLocks
from src.tests.fakes.log_context import RecordingLogContext
from src.tests.fakes.services import (
    agent_service,
    knowledge_service,
    phone_number_service,
    resolved_case_service,
)

EXAMPLES = Path("src/application/handlers/messages/contract/examples")


def example(name: str) -> dict:
    return json.loads((EXAMPLES / f"{name}.json").read_text())


class World:
    """The handler over fakes, counting the units of work it opened."""

    def __init__(self, max_bytes: int = 20 * 1024 * 1024) -> None:
        clock = FixedClock()
        self.agents = FakeAgentRepository()
        numbers = FakePhoneNumberRepository()
        self.knowledge = FakeKnowledgeRepository()
        self.bottlenecks = FakeBottleneckRepository()
        self.documents = FakeDocumentStore(
            {
                d["s3_key"]: f"About {d['title']}."
                for d in example("knowledge.updated")["payload"]["documents"]
            }
        )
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
            replace_knowledge=ReplaceBusinessKnowledgeUseCase(
                knowledge_service(self.knowledge, clock=clock),
                KnowledgeSnapshotService(
                    FakeKnowledgeSnapshotRepository(),
                    self.documents,
                    FakeLocks(),
                    clock,
                ),
                ChunkingService(600),
                RecordingLogContext(),
                max_bytes=max_bytes,
                max_chunks=40_000,
            ),
            delete_resolved_case=DeleteResolvedCaseUseCase(
                resolved_case_service(self.bottlenecks, clock=clock),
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


async def test_applies_a_knowledge_snapshot():
    world = World()
    message = example("knowledge.updated")

    await world.handle(json.dumps(message))

    business = BusinessSlug(message["payload"]["business_id"])
    chunks = sorted(world.knowledge.chunks.values(), key=lambda c: c.content)
    assert [(c.content, c.title, c.business_id) for c in chunks] == [
        ("About FAQ.", "FAQ", business),
        ("About Prices.", "Prices", business),
    ]


async def test_a_snapshot_too_large_is_unreadable_and_names_no_content():
    world = World(max_bytes=5)

    with pytest.raises(UnreadableMessageError) as raised:
        await world.handle(json.dumps(example("knowledge.updated")))

    assert "About" not in str(raised.value)
    assert world.knowledge.chunks == {}


async def test_a_document_that_is_not_text_is_unreadable():
    world = World()
    message = example("knowledge.updated")
    world.documents.documents[message["payload"]["documents"][0]["s3_key"]] = b"\xff"

    with pytest.raises(UnreadableMessageError):
        await world.handle(json.dumps(message))


async def test_a_missing_document_is_worth_another_try():
    world = World()
    world.documents.documents.clear()

    with pytest.raises(Exception) as raised:
        await world.handle(json.dumps(example("knowledge.updated")))

    assert not isinstance(raised.value, UnreadableMessageError)


async def test_applies_a_deleted_resolved_case():
    world = World()
    message = example("bottleneck.deleted")
    payload = message["payload"]
    world.bottlenecks.bottlenecks.append(
        Bottleneck(
            id=uuid.UUID(payload["bottleneck_id"]),
            problem="Wants to move a booking.",
            resolution="Rebooked to Friday.",
            embedding=embedding_at(0.9),
            agent_id=uuid.uuid4(),
            business_id=BusinessSlug(payload["business_id"]),
            created_at=NOW,
        )
    )

    await world.handle(json.dumps(message))
    # A redelivery finds nothing and is acknowledged all the same.
    await world.handle(json.dumps(message))

    assert world.bottlenecks.bottlenecks == []
