import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { outboxMessages } from '@drizzle/db/schema';
import { currentDb } from '@drizzle/transaction';
import { OutboxMessageEntity } from '@shared/messaging/outbox-message.entity';
import { OutboxRepository } from '@shared/messaging/outbox.repository';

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
}
