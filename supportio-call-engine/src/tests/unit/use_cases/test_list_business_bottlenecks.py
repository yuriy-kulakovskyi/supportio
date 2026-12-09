import uuid

from src.application.use_cases.list_business_bottlenecks import (
    ListBusinessBottlenecksQuery,
    ListBusinessBottlenecksUseCase,
)
from src.domain.entities.bottleneck import Bottleneck
from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.embedding import Embedding
from src.infrastructure.repositories.bottleneck_repository import BottleneckRepository
from src.tests.fakes.clock import NOW
from src.tests.fakes.services import resolved_case_service

ACME = BusinessSlug("acme")
GLOBEX = BusinessSlug("globex")


class FakeBottleneckRepository(BottleneckRepository):
    """Just enough of the repository for this use case.

    Scopes like the real one: a business sees every row of that business
    plus the agent's own business-less rows, and an agent without a business
    sees only its own rows.
    """

    def __init__(self, bottlenecks: list[Bottleneck]) -> None:
        self._bottlenecks = bottlenecks
        self.list_calls: list[tuple[BusinessSlug | None, uuid.UUID, int, int]] = []

    async def list_for_business(
        self,
        *,
        business_id: BusinessSlug | None,
        agent_id: uuid.UUID,
        limit: int = 50,
        offset: int = 0,
    ) -> list[Bottleneck]:
        self.list_calls.append((business_id, agent_id, limit, offset))
        if business_id is None:
            visible = [b for b in self._bottlenecks if b.agent_id == agent_id]
        else:
            visible = [
                b
                for b in self._bottlenecks
                if b.business_id == business_id
                or (b.business_id is None and b.agent_id == agent_id)
            ]
        return visible[offset : offset + limit]

    async def save_many(self, bottlenecks):
        raise NotImplementedError

    async def replace_for_call(self, call_id, bottlenecks):
        raise NotImplementedError

    async def replace_business_cases(self, business_id, cases):
        raise NotImplementedError

    async def search(self, *, business_id, agent_id, query_embedding, limit=3):
        raise NotImplementedError

    async def list_for_agent(self, agent_id, limit=50, offset=0):
        raise NotImplementedError

    async def list_for_call(self, call_id):
        raise NotImplementedError

    async def delete(self, bottleneck_id, business_id):
        raise NotImplementedError

    async def delete_for_call(self, call_id):
        raise NotImplementedError


def make_bottleneck(
    business_id: BusinessSlug | None, agent_id: uuid.UUID, problem: str
) -> Bottleneck:
    return Bottleneck(
        created_at=NOW,
        business_id=business_id,
        agent_id=agent_id,
        problem=problem,
        resolution="Fixed it.",
        embedding=Embedding.of([1.0, 0.0, 0.0], "test-model"),
    )


async def test_includes_cases_from_other_agents_of_the_same_business():
    agent_id, teammate_id = uuid.uuid4(), uuid.uuid4()
    own = make_bottleneck(ACME, agent_id, "Refund is late")
    teammates = make_bottleneck(ACME, teammate_id, "Card was charged twice")
    use_case = ListBusinessBottlenecksUseCase(
        resolved_case_service(FakeBottleneckRepository([own, teammates]))
    )

    result = await use_case.execute(
        ListBusinessBottlenecksQuery(business_id=ACME, agent_id=agent_id)
    )

    assert result == [own, teammates]


async def test_excludes_cases_of_other_businesses():
    agent_id, stranger_id = uuid.uuid4(), uuid.uuid4()
    own = make_bottleneck(ACME, agent_id, "Refund is late")
    foreign = make_bottleneck(GLOBEX, stranger_id, "Password reset fails")
    use_case = ListBusinessBottlenecksUseCase(
        resolved_case_service(FakeBottleneckRepository([own, foreign]))
    )

    result = await use_case.execute(
        ListBusinessBottlenecksQuery(business_id=ACME, agent_id=agent_id)
    )

    assert result == [own]


async def test_without_a_business_falls_back_to_the_agents_own_cases():
    agent_id, other_id = uuid.uuid4(), uuid.uuid4()
    own = make_bottleneck(None, agent_id, "Refund is late")
    other = make_bottleneck(None, other_id, "Password reset fails")
    use_case = ListBusinessBottlenecksUseCase(
        resolved_case_service(FakeBottleneckRepository([own, other]))
    )

    result = await use_case.execute(
        ListBusinessBottlenecksQuery(business_id=None, agent_id=agent_id)
    )

    assert result == [own]


async def test_passes_scope_and_paging_to_the_repository():
    agent_id = uuid.uuid4()
    repository = FakeBottleneckRepository([])
    use_case = ListBusinessBottlenecksUseCase(resolved_case_service(repository))

    await use_case.execute(
        ListBusinessBottlenecksQuery(
            business_id=ACME, agent_id=agent_id, limit=10, offset=20
        )
    )

    assert repository.list_calls == [(ACME, agent_id, 10, 20)]


async def test_defaults_to_first_page_of_fifty():
    agent_id = uuid.uuid4()
    repository = FakeBottleneckRepository([])
    use_case = ListBusinessBottlenecksUseCase(resolved_case_service(repository))

    await use_case.execute(
        ListBusinessBottlenecksQuery(business_id=ACME, agent_id=agent_id)
    )

    assert repository.list_calls == [(ACME, agent_id, 50, 0)]
