import { Injectable } from '@nestjs/common';

import { KnowledgeDocumentService } from '@modules/knowledge/application/services/knowledge-document.service';
import { KnowledgeSnapshotService } from '@modules/knowledge/application/services/knowledge-snapshot.service';
import { KnowledgeDocumentNotFoundError } from '@modules/knowledge/domain/errors/knowledge.errors';
import { KnowledgeDocumentView } from '@modules/knowledge/domain/interfaces/knowledge.interface';

export interface GetKnowledgeDocumentQuery {
  businessId: string;
  documentId: string;
}

@Injectable()
export class GetKnowledgeDocumentUseCase {
  constructor(
    private readonly documents: KnowledgeDocumentService,
    private readonly snapshots: KnowledgeSnapshotService,
  ) {}

  async execute(
    query: GetKnowledgeDocumentQuery,
  ): Promise<KnowledgeDocumentView> {
    const document = await this.documents.findById(
      query.documentId,
      query.businessId,
    );
    if (!document) throw new KnowledgeDocumentNotFoundError();

    const snapshot = await this.snapshots.find(query.businessId);
    return {
      document,
      // No row yet: nothing was ever sent, so the document is on its way.
      syncStatus: snapshot?.syncStatusOf(document.updatedAt) ?? 'pending',
    };
  }
}
