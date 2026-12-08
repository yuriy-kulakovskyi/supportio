import { Injectable } from '@nestjs/common';

import { KnowledgeDocumentService } from '@modules/knowledge/application/services/knowledge-document.service';
import { KnowledgeDocumentEntity } from '@modules/knowledge/domain/entities/knowledge-document.entity';
import { KnowledgeDocumentNotFoundError } from '@modules/knowledge/domain/errors/knowledge.errors';

export interface DeleteKnowledgeDocumentCommand {
  businessId: string;
  documentId: string;
}

// Soft: the row stays, but the document leaves the business's knowledge, so
// it no longer counts toward the size cap. A deleted one is not found again.
@Injectable()
export class DeleteKnowledgeDocumentUseCase {
  constructor(private readonly documents: KnowledgeDocumentService) {}

  async execute(
    command: DeleteKnowledgeDocumentCommand,
  ): Promise<KnowledgeDocumentEntity> {
    const document = await this.documents.findById(
      command.documentId,
      command.businessId,
    );
    if (!document) throw new KnowledgeDocumentNotFoundError();

    document.delete(new Date());
    await this.documents.save(document);
    return document;
  }
}
