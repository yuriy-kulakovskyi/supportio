import { and, desc, eq, isNull } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { agents } from '@drizzle/db/schema';
import { currentDb } from '@drizzle/transaction';
import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';
import {
  toEntity,
  toRow,
} from '@modules/agent/infrastructure/db/mappers/agent.mapper';
import { AgentRepository } from '@modules/agent/infrastructure/repositories/agent.repository';

// The id column is a uuid: anything else can't exist, and Postgres would
// reject it with an error instead of finding nothing.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class DrizzleAgentRepository extends AgentRepository {
  constructor(private readonly db: NodePgDatabase) {
    super();
  }

  async findById(id: string, businessId: string): Promise<AgentEntity | null> {
    if (!UUID.test(id)) return null;

    const [row] = await currentDb(this.db)
      .select()
      .from(agents)
      .where(
        and(
          eq(agents.id, id),
          eq(agents.businessId, businessId),
          isNull(agents.deletedAt),
        ),
      )
      .limit(1);
    return row ? toEntity(row) : null;
  }

  async belongsTo(id: string, businessId: string): Promise<boolean> {
    if (!UUID.test(id)) return false;

    const [row] = await currentDb(this.db)
      .select({ id: agents.id })
      .from(agents)
      .where(and(eq(agents.id, id), eq(agents.businessId, businessId)))
      .limit(1);
    return row !== undefined;
  }

  async findByBusiness(businessId: string): Promise<AgentEntity[]> {
    const rows = await currentDb(this.db)
      .select()
      .from(agents)
      .where(and(eq(agents.businessId, businessId), isNull(agents.deletedAt)))
      // The id breaks ties, so agents created together keep a stable order.
      .orderBy(desc(agents.createdAt), desc(agents.id));
    return rows.map(toEntity);
  }

  async save(agent: AgentEntity): Promise<boolean> {
    try {
      // A savepoint inside an open transaction: a taken number then rolls
      // back only this insert, where Postgres would otherwise abort the whole
      // transaction and fail every statement after it.
      await currentDb(this.db).transaction(async (tx) => {
        await tx
          .insert(agents)
          .values(toRow(agent))
          .onConflictDoUpdate({ target: agents.id, set: toRow(agent) });
      });
      return true;
    } catch (error) {
      if (isPhoneNumberTaken(error)) return false;
      throw error;
    }
  }
}

// Drizzle wraps the driver's error, so the Postgres code sits on `cause`.
function isPhoneNumberTaken(error: unknown): boolean {
  const pg = (error as { cause?: { code?: string; constraint?: string } })
    .cause;
  return pg?.code === '23505' && pg.constraint === 'agent_phone_number_idx';
}
