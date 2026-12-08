import { KnowledgeSnapshotEntity } from '@modules/knowledge/domain/entities/knowledge-snapshot.entity';
import { KnowledgeSnapshotRepository } from '@modules/knowledge/infrastructure/repositories/knowledge-snapshot.repository';

const later = (a: Date | null, b: Date) =>
  a && a.getTime() > b.getTime() ? a : b;

export class InMemoryKnowledgeSnapshotRepository extends KnowledgeSnapshotRepository {
  readonly rows = new Map<string, KnowledgeSnapshotEntity>();

  find(businessId: string): Promise<KnowledgeSnapshotEntity | null> {
    return Promise.resolve(this.rows.get(businessId) ?? null);
  }

  request(businessId: string, now: Date): Promise<void> {
    const row = this.rows.get(businessId);
    this.rows.set(
      businessId,
      row
        ? new KnowledgeSnapshotEntity(
            businessId,
            later(row.requestedAt, now),
            row.lastSnapshotAt,
            row.lastError,
            row.createdAt,
          )
        : new KnowledgeSnapshotEntity(businessId, now, null, null, now),
    );
    return Promise.resolve();
  }

  recordSent(businessId: string, snapshotAt: Date): Promise<void> {
    const row = this.rows.get(businessId);
    if (row) {
      this.rows.set(
        businessId,
        new KnowledgeSnapshotEntity(
          businessId,
          row.requestedAt,
          later(row.lastSnapshotAt, snapshotAt),
          null,
          row.createdAt,
        ),
      );
    }
    return Promise.resolve();
  }

  recordError(businessId: string, error: string): Promise<void> {
    const row = this.rows.get(businessId);
    if (row) {
      this.rows.set(
        businessId,
        new KnowledgeSnapshotEntity(
          businessId,
          row.requestedAt,
          row.lastSnapshotAt,
          error,
          row.createdAt,
        ),
      );
    }
    return Promise.resolve();
  }
}
