import uuid

from src.application.use_cases.list_agent_bottlenecks import (
    ListAgentBottlenecksQuery,
    ListAgentBottlenecksUseCase,
)
from src.domain.entities.bottleneck import Bottleneck
from src.domain.value_objects.embedding import Embedding
from src.infrastructure.repositories.bottleneck_repository import BottleneckRepository
from src.tests.fakes.clock import NOW
from src.tests.fakes.services import resolved_case_service


class FakeBottleneckRepository(BottleneckRepository):
    def __init__(self, bottlenecks: list[Bottleneck]) -> None:
        self._bottlenecks = bottlenecks
        self.list_calls: list[tuple[uuid.UUID, int, int]] = []

    async def list_for_agent(
        self, agent_id: uuid.UUID, limit: int = 50, offset: int = 0
    ) -> list[Bottleneck]:
        self.list_calls.append((agent_id, limit, offset))
        own = [b for b in self._bottlenecks if b.agent_id == agent_id]
        return own[offset : offset + limit]

    async def save_many(self, bottlenecks):
        raise NotImplementedError

    async def replace_for_call(self, call_id, bottlenecks):
        raise NotImplementedError

    async def replace_business_cases(self, business_id, cases):
        raise NotImplementedError

    async def search(self, *, business_id, agent_id, query_embedding, limit=3):
        raise NotImplementedError

    async def list_for_business(self, *, business_id, agent_id, limit=50, offset=0):
        raise NotImplementedError

    async def list_for_call(self, call_id):
        raise NotImplementedError

    async def delete(self, bottleneck_id, business_id):
        raise NotImplementedError

    async def delete_for_call(self, call_id):
        raise NotImplementedError


def make_bottleneck(agent_id: uuid.UUID, problem: str) -> Bottleneck:
    return Bottleneck(
        created_at=NOW,
        agent_id=agent_id,
        problem=problem,
        resolution="Fixed it.",
        embedding=Embedding.of([1.0, 0.0, 0.0], "test-model"),
    )


async def test_returns_only_this_agents_cases():
    agent_id, other_agent_id = uuid.uuid4(), uuid.uuid4()
    own = make_bottleneck(agent_id, "Refund is late")
    foreign = make_bottleneck(other_agent_id, "Password reset fails")
    use_case = ListAgentBottlenecksUseCase(
        resolved_case_service(FakeBottleneckRepository([own, foreign]))
    )

    result = await use_case.execute(ListAgentBottlenecksQuery(agent_id=agent_id))

    assert result == [own]


async def test_passes_limit_and_offset_to_the_repository():
    agent_id = uuid.uuid4()
    repository = FakeBottleneckRepository([])
    use_case = ListAgentBottlenecksUseCase(resolved_case_service(repository))

    await use_case.execute(
        ListAgentBottlenecksQuery(agent_id=agent_id, limit=10, offset=20)
    )

    assert repository.list_calls == [(agent_id, 10, 20)]


async def test_defaults_to_first_page_of_fifty():
    agent_id = uuid.uuid4()
    repository = FakeBottleneckRepository([])
    use_case = ListAgentBottlenecksUseCase(resolved_case_service(repository))

    await use_case.execute(ListAgentBottlenecksQuery(agent_id=agent_id))

    assert repository.list_calls == [(agent_id, 50, 0)]
