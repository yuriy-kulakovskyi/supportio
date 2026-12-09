import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { processedMessages } from '@drizzle/db/schema';
import { currentDb } from '@drizzle/transaction';
import { ProcessedMessageRepository } from '@modules/messaging/infrastructure/repositories/processed-message.repository';

export class DrizzleProcessedMessageRepository extends ProcessedMessageRepository {
  constructor(private readonly db: NodePgDatabase) {
    super();
  }

  // Insert first rather than look first: the primary key makes a concurrent
  // duplicate wait for this transaction instead of running alongside it.
  async markProcessed(
    eventId: string,
    type: string,
    now: Date,
  ): Promise<boolean> {
    const rows = await currentDb(this.db)
      .insert(processedMessages)
      .values({ eventId, type, processedAt: now })
      .onConflictDoNothing({ target: processedMessages.eventId })
      .returning({ eventId: processedMessages.eventId });
    return rows.length === 1;
  }
}
