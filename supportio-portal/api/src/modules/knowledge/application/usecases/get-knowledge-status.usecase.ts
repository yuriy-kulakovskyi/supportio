import { Injectable } from '@nestjs/common';

import { KnowledgeSnapshotService } from '@modules/knowledge/application/services/knowledge-snapshot.service';
import { KnowledgeStatus } from '@modules/knowledge/domain/interfaces/knowledge.interface';

// A business that never edited its knowledge has nothing to send yet, so it
// gets an empty status rather than a 404.
@Injectable()
export class GetKnowledgeStatusUseCase {
  constructor(private readonly snapshots: KnowledgeSnapshotService) {}

  async execute(businessId: string): Promise<KnowledgeStatus> {
    const snapshot = await this.snapshots.find(businessId);
    if (!snapshot) {
      return { lastSnapshotAt: null, lastError: null, pending: false };
    }
    return {
      lastSnapshotAt: snapshot.lastSnapshotAt,
      lastError: snapshot.lastError,
      pending: snapshot.isPending,
    };
  }
}
