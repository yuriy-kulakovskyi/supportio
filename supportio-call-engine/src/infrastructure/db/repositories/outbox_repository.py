"""The outbox over Postgres.

Written with Core statements rather than the ORM: every operation here is a
single conditional INSERT or UPDATE whose WHERE clause *is* the logic (only
if no pending duplicate, only if still processing, only rows nobody else has
locked). Loading objects into the session first would split each into a
read and a write, and reopen the races the one statement closes.
"""

import uuid
from datetime import datetime, timedelta
from typing import cast

from sqlalchemy import (
    Table,
    and_,
    exists,
    func,
    insert,
    literal,
    or_,
    select,
    update,
)
from sqlalchemy.ext.asyncio import AsyncSession

from src.domain.entities.outbox_message import (
    KIND_JOB,
    STATUS_DONE,
    STATUS_FAILED,
    STATUS_PENDING,
    STATUS_PROCESSING,
    OutboxMessage,
)
from src.infrastructure.db import mappers
from src.infrastructure.db.models.outbox import OutboxMessageModel
from src.infrastructure.repositories.outbox_repository import OutboxRepository

# Declared as a FromClause on the model; it is the mapped Table.
_outbox = cast(Table, OutboxMessageModel.__table__)
_c = _outbox.c


class SqlAlchemyOutboxRepository(OutboxRepository):
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def add(self, message: OutboxMessage) -> bool:
        if message.available_at is None:
            raise ValueError("available_at is required")

        values = {
            "id": message.id,
            "kind": message.kind,
            "type": message.type,
            "payload": message.payload,
            "dedupe_key": message.dedupe_key,
            "status": message.status,
            "attempts": message.attempts,
            "available_at": message.available_at,
            "locked_until": message.locked_until,
            "last_error": message.last_error,
            "processed_at": message.processed_at,
            "created_at": message.created_at,
        }
        if message.dedupe_key is None:
            await self._session.execute(insert(_outbox).values(**values))
            return True

        # One statement, so the check and the insert see the same snapshot.
        # Two transactions racing past it can still both insert; that costs
        # one duplicate run of idempotent work, which is why there is no
        # unique index to turn it into a failed webhook instead.
        duplicate = exists().where(
            _c.type == message.type,
            _c.dedupe_key == message.dedupe_key,
            _c.status == STATUS_PENDING,
        )
        # Typed literals: a bare parameter in a SELECT list would reach
        # Postgres untyped (and a None as text), not as its column's type.
        source = select(
            *(literal(value, _c[name].type) for name, value in values.items())
        ).where(~duplicate)
        result = await self._session.execute(
            insert(_outbox).from_select(list(values), source)
        )
        return _rowcount(result) == 1

    async def claim_batch(
        self, kind: str, *, limit: int, lease: timedelta, now: datetime
    ) -> list[OutboxMessage]:
        # SKIP LOCKED is what lets several workers poll the same table: each
        # takes the rows nobody else holds instead of queueing behind them.
        # A CTE, so the locked set is decided once and not re-evaluated per
        # row of the UPDATE.
        picked = (
            select(_c.id)
            .where(
                _c.kind == kind,
                or_(
                    and_(_c.status == STATUS_PENDING, _c.available_at <= now),
                    # A worker that died mid-message never released its rows.
                    and_(_c.status == STATUS_PROCESSING, _c.locked_until < now),
                ),
            )
            .order_by(_c.available_at)
            .limit(limit)
            .with_for_update(skip_locked=True)
            .cte("picked")
        )
        result = await self._session.execute(
            update(_outbox)
            .where(_c.id == picked.c.id)
            .values(
                status=STATUS_PROCESSING,
                locked_until=now + lease,
                attempts=_c.attempts + 1,
            )
            .returning(*_c)
        )
        messages = [mappers.outbox_to_entity(row) for row in result.mappings()]
        # RETURNING has no order of its own; keep the claim order.
        return sorted(messages, key=lambda m: (m.available_at or now, str(m.id)))

    async def mark_done(self, message_id: uuid.UUID, *, now: datetime) -> None:
        await self._finish(
            message_id, status=STATUS_DONE, processed_at=now, last_error=None
        )

    async def mark_retry(
        self, message_id: uuid.UUID, *, error: str, available_at: datetime
    ) -> None:
        await self._session.execute(
            update(_outbox)
            .where(_c.id == message_id, _c.status == STATUS_PROCESSING)
            .values(
                status=STATUS_PENDING,
                available_at=available_at,
                locked_until=None,
                last_error=error,
            )
        )

    async def defer(self, message_id: uuid.UUID, *, available_at: datetime) -> None:
        await self._session.execute(
            update(_outbox)
            .where(_c.id == message_id, _c.status == STATUS_PROCESSING)
            .values(
                status=STATUS_PENDING,
                available_at=available_at,
                locked_until=None,
                attempts=func.greatest(_c.attempts - 1, 0),
            )
        )

    async def has_unfinished_jobs(self, dedupe_key: str) -> bool:
        unfinished = exists().where(
            _c.kind == KIND_JOB,
            _c.dedupe_key == dedupe_key,
            _c.status.in_((STATUS_PENDING, STATUS_PROCESSING)),
        )
        return bool(await self._session.scalar(select(unfinished)))

    async def mark_failed(
        self, message_id: uuid.UUID, *, error: str, now: datetime
    ) -> None:
        await self._finish(
            message_id, status=STATUS_FAILED, processed_at=now, last_error=error
        )

    async def release(self, message_ids: list[uuid.UUID]) -> int:
        if not message_ids:
            return 0
        result = await self._session.execute(
            update(_outbox)
            .where(_c.id.in_(message_ids), _c.status == STATUS_PROCESSING)
            .values(
                status=STATUS_PENDING,
                locked_until=None,
                attempts=func.greatest(_c.attempts - 1, 0),
            )
        )
        return _rowcount(result)

    async def get(self, message_id: uuid.UUID) -> OutboxMessage | None:
        result = await self._session.execute(select(_outbox).where(_c.id == message_id))
        row = result.mappings().first()
        return mappers.outbox_to_entity(row) if row else None

    async def list(self, *, status: str | None, limit: int) -> list[OutboxMessage]:
        query = select(_outbox).order_by(_c.created_at.desc(), _c.id).limit(limit)
        if status is not None:
            query = query.where(_c.status == status)
        result = await self._session.execute(query)
        return [mappers.outbox_to_entity(row) for row in result.mappings()]

    async def retry_now(self, message_id: uuid.UUID, *, now: datetime) -> bool:
        result = await self._session.execute(
            update(_outbox)
            .where(
                _c.id == message_id,
                _c.status.in_((STATUS_PENDING, STATUS_FAILED)),
            )
            .values(
                status=STATUS_PENDING,
                available_at=now,
                attempts=0,
                locked_until=None,
                last_error=None,
                processed_at=None,
            )
        )
        return _rowcount(result) == 1

    async def count_by_status(self) -> dict[str, int]:
        result = await self._session.execute(
            select(_c.status, func.count()).group_by(_c.status)
        )
        return {status: int(count) for status, count in result.all()}

    async def oldest_pending_available_at(self) -> datetime | None:
        return await self._session.scalar(
            select(func.min(_c.available_at)).where(_c.status == STATUS_PENDING)
        )

    # --- internals ---------------------------------------------------------

    async def _finish(
        self,
        message_id: uuid.UUID,
        *,
        status: str,
        processed_at: datetime,
        last_error: str | None,
    ) -> None:
        # Only a message still being processed: one an operator re-queued in
        # the meantime keeps the state they gave it.
        await self._session.execute(
            update(_outbox)
            .where(_c.id == message_id, _c.status == STATUS_PROCESSING)
            .values(
                status=status,
                processed_at=processed_at,
                locked_until=None,
                last_error=last_error,
            )
        )


def _rowcount(result: object) -> int:
    # The async Result types do not declare rowcount, though DML results
    # carry it.
    return int(getattr(result, "rowcount", 0) or 0)
