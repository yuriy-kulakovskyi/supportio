import { eq, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { knowledgeSnapshots } from '@drizzle/db/schema';
import { currentDb } from '@drizzle/transaction';
import { KnowledgeSnapshotEntity } from '@modules/knowledge/domain/entities/knowledge-snapshot.entity';
import { toEntity } from '@modules/knowledge/infrastructure/db/mappers/knowledge-snapshot.mapper';
import { KnowledgeSnapshotRepository } from '@modules/knowledge/infrastructure/repositories/knowledge-snapshot.repository';

export class DrizzleKnowledgeSnapshotRepository extends KnowledgeSnapshotRepository {
  constructor(private readonly db: NodePgDatabase) {
    super();
  }

  async find(businessId: string): Promise<KnowledgeSnapshotEntity | null> {
    const [row] = await currentDb(this.db)
      .select()
      .from(knowledgeSnapshots)
      .where(eq(knowledgeSnapshots.businessId, businessId))
      .limit(1);
    return row ? toEntity(row) : null;
  }

  async request(businessId: string, now: Date): Promise<void> {
    await currentDb(this.db)
      .insert(knowledgeSnapshots)
      .values({ businessId, requestedAt: now, createdAt: now })
      .onConflictDoUpdate({
        target: knowledgeSnapshots.businessId,
        // greatest(): instances' clocks can disagree a little.
        set: {
          requestedAt: sql`greatest(${knowledgeSnapshots.requestedAt}, excluded."requestedAt")`,
        },
      });
  }

  async recordSent(businessId: string, snapshotAt: Date): Promise<void> {
    await currentDb(this.db)
      .update(knowledgeSnapshots)
      .set({
        lastSnapshotAt: sql`greatest(${knowledgeSnapshots.lastSnapshotAt}, ${snapshotAt})`,
        lastError: null,
      })
      .where(eq(knowledgeSnapshots.businessId, businessId));
  }

  async recordError(businessId: string, error: string): Promise<void> {
    await currentDb(this.db)
      .update(knowledgeSnapshots)
      .set({ lastError: error })
      .where(eq(knowledgeSnapshots.businessId, businessId));
  }
}
