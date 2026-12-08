import { Injectable } from '@nestjs/common';

import { KnowledgeSnapshotEntity } from '@modules/knowledge/domain/entities/knowledge-snapshot.entity';
import { KnowledgeSnapshotRepository } from '@modules/knowledge/infrastructure/repositories/knowledge-snapshot.repository';

@Injectable()
export class KnowledgeSnapshotService {
  constructor(private readonly snapshots: KnowledgeSnapshotRepository) {}

  find(businessId: string): Promise<KnowledgeSnapshotEntity | null> {
    return this.snapshots.find(businessId);
  }

  // Call inside the edit's transaction, next to enqueueing
  // `knowledgeSnapshotMessage` with the same `now`.
  request(businessId: string, now: Date): Promise<void> {
    return this.snapshots.request(businessId, now);
  }

  recordSent(businessId: string, snapshotAt: Date): Promise<void> {
    return this.snapshots.recordSent(businessId, snapshotAt);
  }

  recordError(businessId: string, error: string): Promise<void> {
    return this.snapshots.recordError(businessId, error);
  }
}
