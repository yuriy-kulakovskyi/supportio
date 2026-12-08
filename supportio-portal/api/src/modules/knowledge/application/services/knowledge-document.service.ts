import { Injectable } from '@nestjs/common';

import { KnowledgeDocumentEntity } from '@modules/knowledge/domain/entities/knowledge-document.entity';
import { KnowledgeDocumentRepository } from '@modules/knowledge/infrastructure/repositories/knowledge-document.repository';

@Injectable()
export class KnowledgeDocumentService {
  constructor(private readonly documents: KnowledgeDocumentRepository) {}

  findById(
    id: string,
    businessId: string,
  ): Promise<KnowledgeDocumentEntity | null> {
    return this.documents.findById(id, businessId);
  }

  findByBusiness(businessId: string): Promise<KnowledgeDocumentEntity[]> {
    return this.documents.findByBusiness(businessId);
  }

  save(document: KnowledgeDocumentEntity): Promise<void> {
    return this.documents.save(document);
  }
}
