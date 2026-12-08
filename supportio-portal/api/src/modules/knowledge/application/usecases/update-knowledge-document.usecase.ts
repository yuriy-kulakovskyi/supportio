import { Injectable } from '@nestjs/common';

import { KnowledgeDocumentService } from '@modules/knowledge/application/services/knowledge-document.service';
import { KnowledgeSizeService } from '@modules/knowledge/application/services/knowledge-size.service';
import { KnowledgeDocumentEntity } from '@modules/knowledge/domain/entities/knowledge-document.entity';
import { KnowledgeDocumentNotFoundError } from '@modules/knowledge/domain/errors/knowledge.errors';
import { KnowledgeDocumentChanges } from '@modules/knowledge/domain/interfaces/knowledge.interface';

export interface UpdateKnowledgeDocumentCommand {
  businessId: string;
  documentId: string;
  changes: KnowledgeDocumentChanges;
}

@Injectable()
export class UpdateKnowledgeDocumentUseCase {
  constructor(
    private readonly documents: KnowledgeDocumentService,
    private readonly size: KnowledgeSizeService,
  ) {}

  async execute(
    command: UpdateKnowledgeDocumentCommand,
  ): Promise<KnowledgeDocumentEntity> {
    const document = await this.documents.findById(
      command.documentId,
      command.businessId,
    );
    if (!document) throw new KnowledgeDocumentNotFoundError();

    const sizeBefore = document.body.sizeBytes;
    document.update(command.changes, new Date());

    // Only growth is checked, against the new size in place of the old one:
    // a business over the cap (two edits raced past it) can always shrink.
    const added = document.body.sizeBytes - sizeBefore;
    if (added > 0) await this.size.assertFits(command.businessId, added);

    await this.documents.save(document);
    return document;
  }
}
