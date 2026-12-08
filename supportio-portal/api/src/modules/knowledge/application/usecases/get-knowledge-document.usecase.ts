import { Injectable } from '@nestjs/common';

import { KnowledgeDocumentService } from '@modules/knowledge/application/services/knowledge-document.service';
import { KnowledgeDocumentEntity } from '@modules/knowledge/domain/entities/knowledge-document.entity';
import { KnowledgeDocumentNotFoundError } from '@modules/knowledge/domain/errors/knowledge.errors';

export interface GetKnowledgeDocumentQuery {
  businessId: string;
  documentId: string;
}

@Injectable()
export class GetKnowledgeDocumentUseCase {
  constructor(private readonly documents: KnowledgeDocumentService) {}

  async execute(
    query: GetKnowledgeDocumentQuery,
  ): Promise<KnowledgeDocumentEntity> {
    const document = await this.documents.findById(
      query.documentId,
      query.businessId,
    );
    if (!document) throw new KnowledgeDocumentNotFoundError();
    return document;
  }
}
