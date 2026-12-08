import { Injectable } from '@nestjs/common';

import { knowledgeSnapshotMessage } from '@modules/knowledge/application/handlers/messages/knowledge-snapshot.message';
import { KnowledgeDocumentService } from '@modules/knowledge/application/services/knowledge-document.service';
import { KnowledgeSizeService } from '@modules/knowledge/application/services/knowledge-size.service';
import { KnowledgeSnapshotService } from '@modules/knowledge/application/services/knowledge-snapshot.service';
import { KnowledgeDocumentEntity } from '@modules/knowledge/domain/entities/knowledge-document.entity';
import { KnowledgeDocumentNotFoundError } from '@modules/knowledge/domain/errors/knowledge.errors';
import { KnowledgeDocumentChanges } from '@modules/knowledge/domain/interfaces/knowledge.interface';
import { OutboxService } from '@modules/messaging/application/services/outbox.service';
import { TransactionService } from '@shared/transactions/transaction.service';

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
    private readonly snapshots: KnowledgeSnapshotService,
    private readonly outbox: OutboxService,
    private readonly transactions: TransactionService,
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
    const now = new Date();
    document.update(command.changes, now);

    // Only growth is checked, against the new size in place of the old one:
    // a business over the cap (two edits raced past it) can always shrink.
    const added = document.body.sizeBytes - sizeBefore;
    if (added > 0) await this.size.assertFits(command.businessId, added);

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
