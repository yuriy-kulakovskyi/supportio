import { and, desc, eq, ilike, isNull, lt, or, SQL } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { bottlenecks } from '@drizzle/db/schema';
import { currentDb } from '@drizzle/transaction';
import { UUID_PATTERN } from '@modules/bottleneck/domain/constants/bottleneck.constants';
import { BottleneckEntity } from '@modules/bottleneck/domain/entities/bottleneck.entity';
import { BottleneckPageQuery } from '@modules/bottleneck/domain/interfaces/bottleneck.interface';
import {
  toEntity,
  toRow,
} from '@modules/bottleneck/infrastructure/db/mappers/bottleneck.mapper';
import { BottleneckRepository } from '@modules/bottleneck/infrastructure/repositories/bottleneck.repository';

// The business's text is matched literally, not as a LIKE pattern.
const escapeLike = (text: string) => text.replace(/[\\%_]/g, '\\$&');

export class DrizzleBottleneckRepository extends BottleneckRepository {
  constructor(private readonly db: NodePgDatabase) {
    super();
  }

  // DO NOTHING rather than an update: a redelivered call must neither revive
  // a case the business deleted nor reset its createdAt.
  async insertNew(entities: BottleneckEntity[]): Promise<void> {
    // An insert with no rows is invalid SQL.
    if (entities.length === 0) return;

    await currentDb(this.db)
      .insert(bottlenecks)
      .values(entities.map(toRow))
      .onConflictDoNothing({ target: bottlenecks.id });
  }

  async findById(
    id: string,
    businessId: string,
  ): Promise<BottleneckEntity | null> {
    // An id from the URL that isn't a UUID would fail the query (500)
    // instead of finding nothing (404).
    if (!UUID_PATTERN.test(id)) return null;

    const [row] = await currentDb(this.db)
      .select()
      .from(bottlenecks)
      .where(
        and(eq(bottlenecks.id, id), eq(bottlenecks.businessId, businessId)),
      )
      .limit(1);
    return row ? toEntity(row) : null;
  }

  async findPage(query: BottleneckPageQuery): Promise<BottleneckEntity[]> {
    const conditions: (SQL | undefined)[] = [
      eq(bottlenecks.businessId, query.businessId),
      isNull(bottlenecks.deletedAt),
    ];
    if (query.agentId) conditions.push(eq(bottlenecks.agentId, query.agentId));
    if (query.search) {
      conditions.push(
        ilike(bottlenecks.problem, `%${escapeLike(query.search)}%`),
      );
    }
    if (query.after) {
      const { learnedAt, id } = query.after;
      conditions.push(
        or(
          lt(bottlenecks.learnedAt, learnedAt),
          and(eq(bottlenecks.learnedAt, learnedAt), lt(bottlenecks.id, id)),
        ),
      );
    }

    const rows = await currentDb(this.db)
      .select()
      .from(bottlenecks)
      .where(and(...conditions))
      .orderBy(desc(bottlenecks.learnedAt), desc(bottlenecks.id))
      .limit(query.limit);
    return rows.map(toEntity);
  }

  // Conditional, so it needs no lock: of two deletes at once, only one
  // finds the case still visible.
  async saveDeletion(bottleneck: BottleneckEntity): Promise<boolean> {
    if (!bottleneck.deletedAt) return false;

    const rows = await currentDb(this.db)
      .update(bottlenecks)
      .set({ deletedAt: bottleneck.deletedAt })
      .where(
        and(eq(bottlenecks.id, bottleneck.id), isNull(bottlenecks.deletedAt)),
      )
      .returning({ id: bottlenecks.id });
    return rows.length === 1;
  }
}
