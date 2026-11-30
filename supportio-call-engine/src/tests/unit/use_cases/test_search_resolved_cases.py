import uuid

from src.application.services.embedding_service import EmbeddingService
from src.application.use_cases.search_resolved_cases import (
    DEFAULT_MIN_SIMILARITY,
    SearchResolvedCasesQuery,
    SearchResolvedCasesUseCase,
)
from src.domain.entities.bottleneck import Bottleneck
from src.domain.value_objects.business import BusinessSlug
from src.tests.fakes import (
    FakeBottleneckRepository,
    FakeEmbeddingProvider,
    embedding_at,
)

ACME = BusinessSlug("acme")
GLOBEX = BusinessSlug("globex")


def case(
    agent_id: uuid.UUID,
    business_id: BusinessSlug | None,
    problem: str,
    similarity: float = 0.95,
) -> Bottleneck:
    return Bottleneck(
        agent_id=agent_id,
        business_id=business_id,
        problem=problem,
        resolution="Fixed it.",
        embedding=embedding_at(similarity),
    )


async def search(
    cases: list[Bottleneck], agent_id: uuid.UUID, business_id: BusinessSlug | None
) -> list[str]:
    use_case = SearchResolvedCasesUseCase(
        FakeBottleneckRepository(cases), EmbeddingService(FakeEmbeddingProvider())
    )
    matches = await use_case.execute(
        SearchResolvedCasesQuery(
            agent_id=agent_id, business_id=business_id, query="refund is late"
        )
    )
    return [m.bottleneck.problem for m in matches]


async def test_cases_learned_by_a_teammate_are_visible():
    agent_id, teammate_id = uuid.uuid4(), uuid.uuid4()
    cases = [case(teammate_id, ACME, "Teammate's fix")]

    assert await search(cases, agent_id, ACME) == ["Teammate's fix"]


async def test_cases_of_another_business_are_never_visible():
    agent_id, stranger_id = uuid.uuid4(), uuid.uuid4()
    cases = [case(stranger_id, GLOBEX, "Globex secret", similarity=0.99)]

    assert await search(cases, agent_id, ACME) == []


async def test_agent_without_a_business_sees_only_its_own_cases():
    agent_id, other_id = uuid.uuid4(), uuid.uuid4()
    cases = [
        case(agent_id, None, "Own fix"),
        case(other_id, None, "Unrelated agent's fix"),
    ]

    assert await search(cases, agent_id, None) == ["Own fix"]


async def test_respects_the_similarity_floor():
    agent_id = uuid.uuid4()
    cases = [
        case(agent_id, ACME, "Close", DEFAULT_MIN_SIMILARITY + 0.01),
        case(agent_id, ACME, "Far", DEFAULT_MIN_SIMILARITY - 0.01),
    ]

    assert await search(cases, agent_id, ACME) == ["Close"]
