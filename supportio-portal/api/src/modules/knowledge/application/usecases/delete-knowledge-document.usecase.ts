import { Injectable } from '@nestjs/common';

import { knowledgeSnapshotMessage } from '@modules/knowledge/application/handlers/messages/knowledge-snapshot.message';
import { KnowledgeDocumentService } from '@modules/knowledge/application/services/knowledge-document.service';
import { KnowledgeSnapshotService } from '@modules/knowledge/application/services/knowledge-snapshot.service';
import { KnowledgeDocumentEntity } from '@modules/knowledge/domain/entities/knowledge-document.entity';
import { KnowledgeDocumentNotFoundError } from '@modules/knowledge/domain/errors/knowledge.errors';
import { OutboxService } from '@modules/messaging/application/services/outbox.service';
import { TransactionService } from '@shared/transactions/transaction.service';

export interface DeleteKnowledgeDocumentCommand {
  businessId: string;
  documentId: string;
}

// Soft: the row stays, but the document leaves the business's knowledge, so
// it no longer counts toward the size cap. A deleted one is not found again.
@Injectable()
export class DeleteKnowledgeDocumentUseCase {
  constructor(
    private readonly documents: KnowledgeDocumentService,
    private readonly snapshots: KnowledgeSnapshotService,
    private readonly outbox: OutboxService,
    private readonly transactions: TransactionService,
  ) {}

  async execute(
    command: DeleteKnowledgeDocumentCommand,
  ): Promise<KnowledgeDocumentEntity> {
    const document = await this.documents.findById(
      command.documentId,
      command.businessId,
    );
    if (!document) throw new KnowledgeDocumentNotFoundError();

    const now = new Date();
    document.delete(now);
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
