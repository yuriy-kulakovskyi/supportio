import { and, asc, eq, inArray, isNull, lt, lte, or } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { outboxMessages } from '@drizzle/db/schema';
import { currentDb } from '@drizzle/transaction';
import {
  OUTBOX_STATUSES,
  OutboxStatus,
  RELAY_LEASE_MS,
} from '@modules/messaging/domain/constants/messaging.constants';
import { OutboxMessageEntity } from '@modules/messaging/domain/entities/outbox-message.entity';
import { OutboxRepository } from '@modules/messaging/infrastructure/repositories/outbox.repository';

type OutboxRow = typeof outboxMessages.$inferSelect;

export class DrizzleOutboxRepository extends OutboxRepository {
  constructor(private readonly db: NodePgDatabase) {
    super();
  }

  async add(message: OutboxMessageEntity): Promise<void> {
    const connection = currentDb(this.db);
    // currentDb hands back the plain database only outside a transaction.
    if (connection === this.db) {
      throw new Error('Outbox messages must be written inside a transaction.');
    }

    await connection.insert(outboxMessages).values({
      id: message.id,
      type: message.type,
      version: message.version,
      payload: message.payload,
      secrets: message.secrets,
      occurredAt: message.occurredAt,
      createdAt: message.createdAt,
      status: message.status,
      attempts: message.attempts,
      availableAt: message.availableAt,
      lockedUntil: message.lockedUntil,
      lastError: message.lastError,
      sentAt: message.sentAt,
    });
  }

  async findStatus(id: string): Promise<OutboxStatus | null> {
    const [row] = await currentDb(this.db)
      .select({ status: outboxMessages.status })
      .from(outboxMessages)
      .where(eq(outboxMessages.id, id))
      .limit(1);
    return row ? toStatus(row.status) : null;
  }

  // One statement: SKIP LOCKED lets two relays poll at once without taking
  // the same rows, and the lease frees a dead relay's rows by itself.
  async claimBatch(limit: number, now: Date): Promise<OutboxMessageEntity[]> {
    const connection = currentDb(this.db);
    const due = connection
      .select({ id: outboxMessages.id })
      .from(outboxMessages)
      .where(
        and(
          eq(outboxMessages.status, 'pending'),
          lte(outboxMessages.availableAt, now),
          or(
            isNull(outboxMessages.lockedUntil),
            lt(outboxMessages.lockedUntil, now),
          ),
        ),
      )
      .orderBy(asc(outboxMessages.createdAt))
      .limit(limit)
      .for('update', { skipLocked: true });

    const rows = await connection
      .update(outboxMessages)
      .set({ lockedUntil: new Date(now.getTime() + RELAY_LEASE_MS) })
      .where(inArray(outboxMessages.id, due))
      .returning();
    // RETURNING keeps no order: oldest first, as claimed.
    return rows
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map(toEntity);
  }

  async markSent(id: string, now: Date): Promise<void> {
    await currentDb(this.db)
      .update(outboxMessages)
      .set({ status: 'sent', sentAt: now, secrets: null, lockedUntil: null })
      .where(eq(outboxMessages.id, id));
  }

  async markFailed(id: string, attempts: number, error: string): Promise<void> {
    await currentDb(this.db)
      .update(outboxMessages)
      .set({
        status: 'failed',
        attempts,
        lastError: error,
        secrets: null,
        lockedUntil: null,
      })
      .where(eq(outboxMessages.id, id));
  }

  async markRetry(
    id: string,
    attempts: number,
    error: string,
    availableAt: Date,
  ): Promise<void> {
    await currentDb(this.db)
      .update(outboxMessages)
      .set({ attempts, lastError: error, availableAt, lockedUntil: null })
      .where(eq(outboxMessages.id, id));
  }
}

function toEntity(row: OutboxRow): OutboxMessageEntity {
  return new OutboxMessageEntity(
    row.id,
    row.type,
    row.version,
    row.payload,
    row.secrets,
    row.occurredAt,
    row.createdAt,
    toStatus(row.status),
    row.attempts,
    row.availableAt,
    row.lockedUntil,
    row.lastError,
    row.sentAt,
  );
}

// The column is a plain varchar, so a hand-edited row could hold anything;
// fail loudly instead of carrying an unknown status around.
function toStatus(value: string): OutboxStatus {
  if (!(OUTBOX_STATUSES as readonly string[]).includes(value)) {
    throw new Error(`Unknown outbox status: ${value}`);
  }
  return value as OutboxStatus;
}
