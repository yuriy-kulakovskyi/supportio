"""In-memory repositories that honour the same contracts as the SQL ones.

Similarity search uses real cosine similarity over the stored vectors, so the
thresholds in the use cases behave exactly as they do against pgvector.
"""

import uuid

from src.domain.entities.agent import Agent
from src.domain.entities.bottleneck import (
    SOURCE_BUSINESS,
    Bottleneck,
    BottleneckMatch,
)
from src.domain.entities.call import Call, CallMatch
from src.domain.entities.caller_profile import CallerProfile
from src.domain.entities.knowledge import Knowledge, KnowledgeMatch
from src.domain.entities.phone_number import PhoneNumber
from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.embedding import Embedding
from src.domain.value_objects.phone import E164Number
from src.infrastructure.repositories.agent_repository import AgentRepository
from src.infrastructure.repositories.bottleneck_repository import BottleneckRepository
from src.infrastructure.repositories.call_repository import CallRepository
from src.infrastructure.repositories.caller_profile_repository import (
    CallerProfileRepository,
)
from src.infrastructure.repositories.knowledge_repository import KnowledgeRepository
from src.infrastructure.repositories.phone_number_repository import (
    PhoneNumberRepository,
)


def _distance(a: Embedding, b: Embedding) -> float:
    return 1.0 - a.cosine_similarity(b)


def in_business_scope(
    row_business: BusinessSlug | None,
    row_agent: uuid.UUID | None,
    business_id: BusinessSlug | None,
    agent_id: uuid.UUID,
) -> bool:
    """Same rule as the SQL `business_scope`: the whole business plus the
    agent's own business-less rows when there is a business, otherwise the
    agent's own rows alone."""
    if business_id is None:
        return row_agent == agent_id
    return row_business == business_id or (
        row_business is None and row_agent == agent_id
    )


class FakeAgentRepository(AgentRepository):
    def __init__(self, agents: list[Agent] | None = None) -> None:
        self.agents: dict[uuid.UUID, Agent] = {a.id: a for a in agents or []}

    async def save(self, agent: Agent) -> Agent:
        self.agents[agent.id] = agent
        return agent

    async def get(self, agent_id: uuid.UUID) -> Agent | None:
        return self.agents.get(agent_id)

    async def get_by_vapi_assistant_id(self, assistant_id: str) -> Agent | None:
        return next(
            (a for a in self.agents.values() if a.vapi_assistant_id == assistant_id),
            None,
        )

    async def get_by_external_id(self, external_id: str) -> Agent | None:
        return next(
            (a for a in self.agents.values() if a.external_id == external_id), None
        )

    async def list_active(self) -> list[Agent]:
        return [a for a in self.agents.values() if a.is_active]

    async def list_all(self) -> list[Agent]:
        return list(self.agents.values())

    async def delete(self, agent_id: uuid.UUID) -> None:
        self.agents.pop(agent_id, None)


class FakePhoneNumberRepository(PhoneNumberRepository):
    def __init__(self, numbers: list[PhoneNumber] | None = None) -> None:
        self.numbers: dict[uuid.UUID, PhoneNumber] = {n.id: n for n in numbers or []}

    async def save(self, phone_number: PhoneNumber) -> PhoneNumber:
        self.numbers[phone_number.id] = phone_number
        return phone_number

    async def get_by_phone_number_id(
        self, phone_number_id: uuid.UUID
    ) -> PhoneNumber | None:
        return self.numbers.get(phone_number_id)

    async def get_by_number(self, number: E164Number) -> PhoneNumber | None:
        return next((n for n in self.numbers.values() if n.number == number), None)

    async def list_for_agent(self, agent_id: uuid.UUID) -> list[PhoneNumber]:
        return [n for n in self.numbers.values() if n.agent_id == agent_id]

    async def delete(self, phone_number_id: uuid.UUID) -> None:
        self.numbers.pop(phone_number_id, None)


class FakeKnowledgeRepository(KnowledgeRepository):
    def __init__(self, chunks: list[Knowledge] | None = None) -> None:
        self.chunks: dict[uuid.UUID, Knowledge] = {c.id: c for c in chunks or []}

    async def save(self, chunk: Knowledge) -> Knowledge:
        self.chunks[chunk.id] = chunk
        return chunk

    async def save_many(self, chunks: list[Knowledge]) -> list[Knowledge]:
        for chunk in chunks:
            self.chunks[chunk.id] = chunk
        return chunks

    async def get(self, knowledge_id: uuid.UUID) -> Knowledge | None:
        return self.chunks.get(knowledge_id)

    async def search(
        self,
        *,
        business_id: BusinessSlug | None,
        agent_id: uuid.UUID,
        query_embedding: Embedding,
        limit: int = 5,
    ) -> list[KnowledgeMatch]:
        matches = [
            KnowledgeMatch(c, _distance(c.embedding, query_embedding))
            for c in self.chunks.values()
            if in_business_scope(c.business_id, c.agent_id, business_id, agent_id)
        ]
        matches.sort(key=lambda m: m.distance)
        return matches[:limit]

    async def replace_for_business(
        self, business_id: BusinessSlug, chunks: list[Knowledge]
    ) -> list[Knowledge]:
        self.chunks = {
            k: c for k, c in self.chunks.items() if c.business_id != business_id
        }
        return await self.save_many(chunks)

    async def replace_for_agent(
        self, agent_id: uuid.UUID, chunks: list[Knowledge]
    ) -> list[Knowledge]:
        self.chunks = {
            k: c
            for k, c in self.chunks.items()
            if not (c.agent_id == agent_id and c.business_id is None)
        }
        return await self.save_many(chunks)


class FakeCallRepository(CallRepository):
    def __init__(self, calls: list[Call] | None = None) -> None:
        self.calls: dict[uuid.UUID, Call] = {c.id: c for c in calls or []}

    async def save(self, call: Call) -> Call:
        self.calls[call.id] = call
        return call

    async def get_by_vapi_call_id(self, vapi_call_id: str) -> Call | None:
        return next(
            (c for c in self.calls.values() if c.vapi_call_id == vapi_call_id), None
        )

    async def search_for_caller(
        self,
        agent_id: uuid.UUID,
        caller_number: E164Number,
        query_embedding: Embedding,
        limit: int = 3,
    ) -> list[CallMatch]:
        matches = [
            CallMatch(c, _distance(c.embedding, query_embedding))
            for c in self.calls.values()
            if c.agent_id == agent_id
            and c.caller_number == caller_number
            and c.embedding is not None
        ]
        matches.sort(key=lambda m: m.distance)
        return matches[:limit]

    async def list_recent_for_caller(
        self, agent_id: uuid.UUID, caller_number: E164Number, limit: int = 3
    ) -> list[Call]:
        own = [
            c
            for c in self.calls.values()
            if c.agent_id == agent_id and c.caller_number == caller_number
        ]
        return own[-limit:][::-1]


class FakeBottleneckRepository(BottleneckRepository):
    """Rows are kept in insertion order; listings return them in that order."""

    def __init__(self, bottlenecks: list[Bottleneck] | None = None) -> None:
        self.bottlenecks: list[Bottleneck] = list(bottlenecks or [])
        self.list_calls: list[tuple] = []

    @staticmethod
    def _in_scope(
        b: Bottleneck, business_id: BusinessSlug | None, agent_id: uuid.UUID
    ) -> bool:
        return in_business_scope(b.business_id, b.agent_id, business_id, agent_id)

    async def save_many(self, bottlenecks: list[Bottleneck]) -> list[Bottleneck]:
        self.bottlenecks.extend(bottlenecks)
        return bottlenecks

    async def replace_for_call(
        self, call_id: uuid.UUID, bottlenecks: list[Bottleneck]
    ) -> list[Bottleneck]:
        self.bottlenecks = [b for b in self.bottlenecks if b.call_id != call_id]
        self.bottlenecks.extend(bottlenecks)
        return bottlenecks

    async def replace_business_cases(
        self, business_id: BusinessSlug, cases: list[Bottleneck]
    ) -> list[Bottleneck]:
        self.bottlenecks = [
            b
            for b in self.bottlenecks
            if not (b.business_id == business_id and b.source == SOURCE_BUSINESS)
        ]
        self.bottlenecks.extend(cases)
        return cases

    async def search(
        self,
        *,
        business_id: BusinessSlug | None,
        agent_id: uuid.UUID,
        query_embedding: Embedding,
        limit: int = 3,
    ) -> list[BottleneckMatch]:
        matches = [
            BottleneckMatch(b, _distance(b.embedding, query_embedding))
            for b in self.bottlenecks
            if self._in_scope(b, business_id, agent_id)
        ]
        matches.sort(key=lambda m: m.distance)
        return matches[:limit]

    async def list_for_agent(
        self, agent_id: uuid.UUID, limit: int = 50, offset: int = 0
    ) -> list[Bottleneck]:
        self.list_calls.append((agent_id, limit, offset))
        own = [b for b in self.bottlenecks if b.agent_id == agent_id]
        return own[offset : offset + limit]

    async def list_for_business(
        self,
        *,
        business_id: BusinessSlug | None,
        agent_id: uuid.UUID,
        limit: int = 50,
        offset: int = 0,
    ) -> list[Bottleneck]:
        self.list_calls.append((business_id, agent_id, limit, offset))
        visible = [
            b for b in self.bottlenecks if self._in_scope(b, business_id, agent_id)
        ]
        return visible[offset : offset + limit]

    async def delete_for_call(self, call_id: uuid.UUID) -> None:
        self.bottlenecks = [b for b in self.bottlenecks if b.call_id != call_id]


class FakeCallerProfileRepository(CallerProfileRepository):
    def __init__(self, profiles: list[CallerProfile] | None = None) -> None:
        self.profiles: dict[uuid.UUID, CallerProfile] = {
            p.id: p for p in profiles or []
        }

    async def get(
        self, agent_id: uuid.UUID, caller_number: E164Number
    ) -> CallerProfile | None:
        return next(
            (
                p
                for p in self.profiles.values()
                if p.agent_id == agent_id and p.caller_number == caller_number
            ),
            None,
        )

    async def save(self, profile: CallerProfile) -> CallerProfile:
        self.profiles[profile.id] = profile
        return profile
