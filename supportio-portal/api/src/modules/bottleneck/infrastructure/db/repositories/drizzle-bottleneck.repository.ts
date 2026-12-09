import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { bottlenecks } from '@drizzle/db/schema';
import { currentDb } from '@drizzle/transaction';
import { BottleneckEntity } from '@modules/bottleneck/domain/entities/bottleneck.entity';
import { toRow } from '@modules/bottleneck/infrastructure/db/mappers/bottleneck.mapper';
import { BottleneckRepository } from '@modules/bottleneck/infrastructure/repositories/bottleneck.repository';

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
}
