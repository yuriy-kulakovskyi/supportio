import { knowledgeSnapshots } from '@drizzle/db/schema';
import { KnowledgeSnapshotEntity } from '@modules/knowledge/domain/entities/knowledge-snapshot.entity';

export type KnowledgeSnapshotRow = typeof knowledgeSnapshots.$inferSelect;

export function toEntity(row: KnowledgeSnapshotRow): KnowledgeSnapshotEntity {
  return new KnowledgeSnapshotEntity(
    row.businessId,
    row.requestedAt,
    row.lastSnapshotAt,
    row.lastError,
    row.createdAt,
  );
}
