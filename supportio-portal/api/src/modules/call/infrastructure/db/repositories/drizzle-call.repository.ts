import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { calls } from '@drizzle/db/schema';
import { currentDb } from '@drizzle/transaction';
import { CallEntity } from '@modules/call/domain/entities/call.entity';
import { toRow } from '@modules/call/infrastructure/db/mappers/call.mapper';
import { CallRepository } from '@modules/call/infrastructure/repositories/call.repository';

export class DrizzleCallRepository extends CallRepository {
  constructor(private readonly db: NodePgDatabase) {
    super();
  }

  // Only a conflict on the id is a redelivery. The same Vapi call under
  // another id is an engine bug, so the unique index fails it loudly.
  async insertNew(call: CallEntity): Promise<boolean> {
    const rows = await currentDb(this.db)
      .insert(calls)
      .values(toRow(call))
      .onConflictDoNothing({ target: calls.id })
      .returning({ id: calls.id });
    return rows.length === 1;
  }
}
