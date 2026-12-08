import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import { KnowledgeDocumentService } from '@modules/knowledge/application/services/knowledge-document.service';
import { KnowledgeSizeService } from '@modules/knowledge/application/services/knowledge-size.service';
import { KnowledgeDocumentEntity } from '@modules/knowledge/domain/entities/knowledge-document.entity';
import { NewKnowledgeDocument } from '@modules/knowledge/domain/interfaces/knowledge.interface';

export type CreateKnowledgeDocumentCommand = Omit<NewKnowledgeDocument, 'id'>;

@Injectable()
export class CreateKnowledgeDocumentUseCase {
  constructor(
    private readonly documents: KnowledgeDocumentService,
    private readonly size: KnowledgeSizeService,
  ) {}

  async execute(
    command: CreateKnowledgeDocumentCommand,
  ): Promise<KnowledgeDocumentEntity> {
    // Built first, so its own rules and its size are known before the
    // business's total is checked.
    const document = KnowledgeDocumentEntity.create(
      { ...command, id: randomUUID() },
      new Date(),
    );
    await this.size.assertFits(command.businessId, document.body.sizeBytes);
    await this.documents.save(document);
    return document;
  }
}
