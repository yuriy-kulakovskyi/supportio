import { Injectable } from '@nestjs/common';

import { KnowledgeDocumentService } from '@modules/knowledge/application/services/knowledge-document.service';
import { KnowledgeSnapshotService } from '@modules/knowledge/application/services/knowledge-snapshot.service';
import { KnowledgeDocumentView } from '@modules/knowledge/domain/interfaces/knowledge.interface';

// The business's live documents, newest first, content included, each with
// whether its agents have it yet.
@Injectable()
export class ListKnowledgeDocumentsUseCase {
  constructor(
    private readonly documents: KnowledgeDocumentService,
    private readonly snapshots: KnowledgeSnapshotService,
  ) {}

  async execute(businessId: string): Promise<KnowledgeDocumentView[]> {
    const [documents, snapshot] = await Promise.all([
      this.documents.findByBusiness(businessId),
      this.snapshots.find(businessId),
    ]);
    return documents.map((document) => ({
      document,
      // No row yet: nothing was ever sent, so the document is on its way.
      syncStatus: snapshot?.syncStatusOf(document.updatedAt) ?? 'pending',
    }));
  }
}
