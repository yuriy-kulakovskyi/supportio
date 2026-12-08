import { Injectable } from '@nestjs/common';

import { KnowledgeDocumentService } from '@modules/knowledge/application/services/knowledge-document.service';
import { KnowledgeDocumentEntity } from '@modules/knowledge/domain/entities/knowledge-document.entity';

// The business's live documents, newest first, content included.
@Injectable()
export class ListKnowledgeDocumentsUseCase {
  constructor(private readonly documents: KnowledgeDocumentService) {}

  execute(businessId: string): Promise<KnowledgeDocumentEntity[]> {
    return this.documents.findByBusiness(businessId);
  }
}
