"""In-memory repositories that honour the same contracts as the SQL ones.

Similarity search uses real cosine similarity over the stored vectors, so the
thresholds in the use cases behave exactly as they do against pgvector.
"""

import uuid
from dataclasses import replace
from datetime import datetime, timedelta

from src.domain.entities.agent import Agent
from src.domain.entities.bottleneck import (
    SOURCE_BUSINESS,
    Bottleneck,
    BottleneckMatch,
)
from src.domain.entities.call import Call, CallMatch
from src.domain.entities.caller_profile import CallerProfile
from src.domain.entities.knowledge import Knowledge, KnowledgeMatch
from src.domain.entities.knowledge_snapshot import KnowledgeSnapshot
from src.domain.entities.outbox_message import (
    KIND_JOB,
    STATUS_DONE,
    STATUS_FAILED,
    STATUS_PENDING,
    STATUS_PROCESSING,
    OutboxMessage,
)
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
from src.infrastructure.repositories.knowledge_snapshot_repository import (
    KnowledgeSnapshotRepository,
)
from src.infrastructure.repositories.outbox_repository import OutboxRepository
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

    async def embeddings_by_hash(
        self, business_id: BusinessSlug, content_hashes: set[str], model: str
    ) -> dict[str, Embedding]:
        return {
            c.content_hash: c.embedding
            for c in self.chunks.values()
            if c.business_id == business_id
            and c.embedding_model == model
            and c.content_hash in content_hashes
        }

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

    async def get(self, call_id: uuid.UUID) -> Call | None:
        return self.calls.get(call_id)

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

    async def list_for_call(self, call_id: uuid.UUID) -> list[Bottleneck]:
        return [b for b in self.bottlenecks if b.call_id == call_id]

    async def delete(self, bottleneck_id: uuid.UUID, business_id: BusinessSlug) -> bool:
        kept = [
            b
            for b in self.bottlenecks
            if not (b.id == bottleneck_id and b.business_id == business_id)
        ]
        deleted = len(kept) < len(self.bottlenecks)
        self.bottlenecks = kept
        return deleted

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


class FakeOutboxRepository(OutboxRepository):
    """The outbox in a dict, with the same claim, dedupe and lease rules as SQL.

    Messages are stored as copies and handed out as copies, so a caller can
    never change a stored row except through the repository, as with SQL.
    """

    def __init__(self, messages: list[OutboxMessage] | None = None) -> None:
        self.messages: dict[uuid.UUID, OutboxMessage] = {
            m.id: replace(m) for m in messages or []
        }

    def all(self) -> list[OutboxMessage]:
        return [replace(m) for m in self.messages.values()]

    async def add(self, message: OutboxMessage) -> bool:
        if message.available_at is None:
            raise ValueError("available_at is required")
        if message.dedupe_key is not None and any(
            m.type == message.type
            and m.dedupe_key == message.dedupe_key
            and m.status == STATUS_PENDING
            for m in self.messages.values()
        ):
            return False
        self.messages[message.id] = replace(message)
        return True

    async def claim_batch(
        self, kind: str, *, limit: int, lease: timedelta, now: datetime
    ) -> list[OutboxMessage]:
        due = [
            m
            for m in self.messages.values()
            if m.kind == kind
            and (
                (
                    m.status == STATUS_PENDING
                    and m.available_at is not None
                    and m.available_at <= now
                )
                or (
                    m.status == STATUS_PROCESSING
                    and m.locked_until is not None
                    and m.locked_until < now
                )
            )
        ]
        due.sort(key=lambda m: m.available_at or now)
        claimed = []
        for message in due[:limit]:
            message.status = STATUS_PROCESSING
            message.locked_until = now + lease
            message.attempts += 1
            claimed.append(replace(message))
        return claimed

    def _processing(self, message_id: uuid.UUID) -> OutboxMessage | None:
        message = self.messages.get(message_id)
        if message is None or message.status != STATUS_PROCESSING:
            return None
        return message

    async def mark_done(self, message_id: uuid.UUID, *, now: datetime) -> None:
        if message := self._processing(message_id):
            message.status = STATUS_DONE
            message.processed_at = now
            message.locked_until = None
            message.last_error = None

    async def mark_retry(
        self, message_id: uuid.UUID, *, error: str, available_at: datetime
    ) -> None:
        if message := self._processing(message_id):
            message.status = STATUS_PENDING
            message.available_at = available_at
            message.locked_until = None
            message.last_error = error

    async def defer(self, message_id: uuid.UUID, *, available_at: datetime) -> None:
        if message := self._processing(message_id):
            message.status = STATUS_PENDING
            message.available_at = available_at
            message.locked_until = None
            message.attempts = max(message.attempts - 1, 0)

    async def has_unfinished_jobs(self, dedupe_key: str) -> bool:
        return any(
            m.kind == KIND_JOB
            and m.dedupe_key == dedupe_key
            and m.status in (STATUS_PENDING, STATUS_PROCESSING)
            for m in self.messages.values()
        )

    async def mark_failed(
        self, message_id: uuid.UUID, *, error: str, now: datetime
    ) -> None:
        if message := self._processing(message_id):
            message.status = STATUS_FAILED
            message.processed_at = now
            message.locked_until = None
            message.last_error = error

    async def release(self, message_ids: list[uuid.UUID]) -> int:
        released = 0
        for message_id in message_ids:
            if message := self._processing(message_id):
                message.status = STATUS_PENDING
                message.locked_until = None
                message.attempts = max(message.attempts - 1, 0)
                released += 1
        return released

    async def get(self, message_id: uuid.UUID) -> OutboxMessage | None:
        message = self.messages.get(message_id)
        return replace(message) if message else None

    async def list(self, *, status: str | None, limit: int) -> list[OutboxMessage]:
        rows = [
            m for m in self.messages.values() if status is None or m.status == status
        ]
        rows.sort(key=lambda m: m.created_at, reverse=True)
        return [replace(m) for m in rows[:limit]]

    async def retry_now(self, message_id: uuid.UUID, *, now: datetime) -> bool:
        message = self.messages.get(message_id)
        if message is None or message.status not in (STATUS_PENDING, STATUS_FAILED):
            return False
        message.status = STATUS_PENDING
        message.available_at = now
        message.attempts = 0
        message.locked_until = None
        message.last_error = None
        message.processed_at = None
        return True

    async def count_by_status(self) -> dict[str, int]:
        counts: dict[str, int] = {}
        for message in self.messages.values():
            counts[message.status] = counts.get(message.status, 0) + 1
        return counts

    async def oldest_pending_available_at(self) -> datetime | None:
        due = [
            m.available_at
            for m in self.messages.values()
            if m.status == STATUS_PENDING and m.available_at is not None
        ]
        return min(due, default=None)


class FakeKnowledgeSnapshotRepository(KnowledgeSnapshotRepository):
    def __init__(self, snapshots: list[KnowledgeSnapshot] | None = None) -> None:
        self.snapshots: dict[BusinessSlug, KnowledgeSnapshot] = {
            s.business_id: s for s in snapshots or []
        }

    async def get(self, business_id: BusinessSlug) -> KnowledgeSnapshot | None:
        return self.snapshots.get(business_id)

    async def save(self, snapshot: KnowledgeSnapshot) -> KnowledgeSnapshot:
        self.snapshots[snapshot.business_id] = snapshot
        return snapshot
