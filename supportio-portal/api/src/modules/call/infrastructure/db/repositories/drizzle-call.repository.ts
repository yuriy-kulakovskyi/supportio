import { and, desc, eq, gte, lt, or, SQL } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { calls } from '@drizzle/db/schema';
import { currentDb } from '@drizzle/transaction';
import { UUID_PATTERN } from '@modules/call/domain/constants/call.constants';
import { CallEntity } from '@modules/call/domain/entities/call.entity';
import { CallPageQuery } from '@modules/call/domain/interfaces/call.interface';
import {
  toEntity,
  toRow,
} from '@modules/call/infrastructure/db/mappers/call.mapper';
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

  async findById(id: string, businessId: string): Promise<CallEntity | null> {
    // An id from the URL that isn't a UUID would fail the query (500)
    // instead of finding nothing (404).
    if (!UUID_PATTERN.test(id)) return null;

    const [row] = await currentDb(this.db)
      .select()
      .from(calls)
      .where(and(eq(calls.id, id), eq(calls.businessId, businessId)))
      .limit(1);
    return row ? toEntity(row) : null;
  }

  async findPage(query: CallPageQuery): Promise<CallEntity[]> {
    const conditions: (SQL | undefined)[] = [
      eq(calls.businessId, query.businessId),
    ];
    if (query.agentId) conditions.push(eq(calls.agentId, query.agentId));
    if (query.callerNumber) {
      conditions.push(eq(calls.callerNumber, query.callerNumber));
    }
    if (query.from) conditions.push(gte(calls.calledAt, query.from));
    if (query.to) conditions.push(lt(calls.calledAt, query.to));
    if (query.after) {
      const { calledAt, id } = query.after;
      conditions.push(
        or(
          lt(calls.calledAt, calledAt),
          and(eq(calls.calledAt, calledAt), lt(calls.id, id)),
        ),
      );
    }

    const rows = await currentDb(this.db)
      .select()
      .from(calls)
      .where(and(...conditions))
      .orderBy(desc(calls.calledAt), desc(calls.id))
      .limit(query.limit);
    return rows.map(toEntity);
  }
}
