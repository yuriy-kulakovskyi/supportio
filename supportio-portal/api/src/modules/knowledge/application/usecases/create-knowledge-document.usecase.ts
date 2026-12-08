import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import { knowledgeSnapshotMessage } from '@modules/knowledge/application/handlers/messages/knowledge-snapshot.message';
import { KnowledgeDocumentService } from '@modules/knowledge/application/services/knowledge-document.service';
import { KnowledgeSizeService } from '@modules/knowledge/application/services/knowledge-size.service';
import { KnowledgeSnapshotService } from '@modules/knowledge/application/services/knowledge-snapshot.service';
import { KnowledgeDocumentEntity } from '@modules/knowledge/domain/entities/knowledge-document.entity';
import { NewKnowledgeDocument } from '@modules/knowledge/domain/interfaces/knowledge.interface';
import { OutboxService } from '@modules/messaging/application/services/outbox.service';
import { TransactionService } from '@shared/transactions/transaction.service';

export type CreateKnowledgeDocumentCommand = Omit<NewKnowledgeDocument, 'id'>;

@Injectable()
export class CreateKnowledgeDocumentUseCase {
  constructor(
    private readonly documents: KnowledgeDocumentService,
    private readonly size: KnowledgeSizeService,
    private readonly snapshots: KnowledgeSnapshotService,
    private readonly outbox: OutboxService,
    private readonly transactions: TransactionService,
  ) {}

  async execute(
    command: CreateKnowledgeDocumentCommand,
  ): Promise<KnowledgeDocumentEntity> {
    // Built first, so its own rules and its size are known before the
    // business's total is checked.
    const now = new Date();
    const document = KnowledgeDocumentEntity.create(
      { ...command, id: randomUUID() },
      now,
    );
    await this.size.assertFits(command.businessId, document.body.sizeBytes);
    // One commit: the edit, the request and the message that sends it
    // never exist without each other.
    await this.transactions.run(async () => {
      await this.documents.save(document);
      await this.snapshots.request(document.businessId, now);
      await this.outbox.enqueue(
        knowledgeSnapshotMessage(document.businessId, now),
        now,
      );
    });
    return document;
  }
}
