import pytest

from src.application.services.knowledge_service import DEFAULT_MIN_SIMILARITY
from src.application.use_cases.calibrate_knowledge_floor import (
    CalibrateKnowledgeFloorQuery,
    CalibrateKnowledgeFloorUseCase,
)
from src.domain.entities.agent import Agent
from src.domain.entities.knowledge import Knowledge
from src.domain.entities.phone_number import PhoneNumber
from src.domain.errors.routing import PhoneNumberNotFoundError
from src.domain.value_objects.phone import E164Number
from src.tests.fakes import (
    FakeAgentRepository,
    FakeEmbeddingProvider,
    FakeKnowledgeRepository,
    FakePhoneNumberRepository,
    at_similarity,
    embedding_at,
)
from src.tests.fakes.clock import NOW
from src.tests.fakes.services import call_routing_service, knowledge_service

NUMBER = E164Number("+380671234567")


def make_use_case(
    agent: Agent, chunks: list[Knowledge], provider: FakeEmbeddingProvider
) -> CalibrateKnowledgeFloorUseCase:
    numbers = FakePhoneNumberRepository(
        [PhoneNumber(created_at=NOW, number=NUMBER, agent_id=agent.id)]
    )
    return CalibrateKnowledgeFloorUseCase(
        call_routing_service(numbers, FakeAgentRepository([agent])),
        knowledge_service(FakeKnowledgeRepository(chunks), provider),
    )


async def test_scores_are_the_raw_top_similarity_even_below_the_floor():
    agent = Agent(created_at=NOW, name="Bot")
    chunk = Knowledge(
        created_at=NOW,
        agent_id=agent.id,
        content="Refunds take five business days.",
        embedding=embedding_at(1.0),
    )
    below_floor = DEFAULT_MIN_SIMILARITY - 0.2
    provider = FakeEmbeddingProvider(
        {"refund?": at_similarity(0.9), "hello": at_similarity(below_floor)}
    )

    scores = await make_use_case(agent, [chunk], provider).execute(
        CalibrateKnowledgeFloorQuery(
            number=NUMBER, on_topic=["refund?"], off_topic=["hello"]
        )
    )

    assert [q for q, _ in scores.on_topic] == ["refund?"]
    assert scores.on_topic[0][1] == pytest.approx(0.9)
    assert [q for q, _ in scores.off_topic] == ["hello"]
    assert scores.off_topic[0][1] == pytest.approx(below_floor)


async def test_an_agent_with_no_knowledge_scores_zero():
    agent = Agent(created_at=NOW, name="Bot")

    scores = await make_use_case(agent, [], FakeEmbeddingProvider()).execute(
        CalibrateKnowledgeFloorQuery(number=NUMBER, on_topic=["a"], off_topic=["b"])
    )

    assert (scores.on_topic, scores.off_topic) == ([("a", 0.0)], [("b", 0.0)])


async def test_an_unroutable_number_raises():
    use_case = CalibrateKnowledgeFloorUseCase(
        call_routing_service(), knowledge_service()
    )

    with pytest.raises(PhoneNumberNotFoundError):
        await use_case.execute(
            CalibrateKnowledgeFloorQuery(number=NUMBER, on_topic=[], off_topic=[])
        )
