import { Injectable } from '@nestjs/common';

import { KnowledgeSnapshotPayload } from '@modules/knowledge/application/handlers/messages/knowledge-snapshot.message';
import {
  DOCUMENT_CONTENT_TYPE,
  documentKey,
  KNOWLEDGE_UPDATED,
  toKnowledgeUpdatedPayload,
} from '@modules/knowledge/application/handlers/messages/knowledge-updated.message';
import { KnowledgeDocumentService } from '@modules/knowledge/application/services/knowledge-document.service';
import { KnowledgeSnapshotService } from '@modules/knowledge/application/services/knowledge-snapshot.service';
import {
  BUSINESS_KNOWLEDGE_MAX_BYTES,
  SNAPSHOT_SEND_ERROR,
  SNAPSHOT_TOO_LARGE_ERROR,
  SNAPSHOT_UPLOAD_CONCURRENCY,
} from '@modules/knowledge/domain/constants/knowledge.constants';
import { KnowledgeDocumentEntity } from '@modules/knowledge/domain/entities/knowledge-document.entity';
import { ObjectStorageService } from '@modules/messaging/application/services/object-storage.service';
import { OutboxService } from '@modules/messaging/application/services/outbox.service';
import { TransactionService } from '@shared/transactions/transaction.service';

// Sends the business's whole knowledge to the call engine, which replaces
// what it had with it: the documents to S3 first, then knowledge.updated
// naming them. Runs from the outbox, so a throw is retried with backoff.
@Injectable()
export class SendKnowledgeSnapshotUseCase {
  constructor(
    private readonly snapshots: KnowledgeSnapshotService,
    private readonly documents: KnowledgeDocumentService,
    private readonly storage: ObjectStorageService,
    private readonly outbox: OutboxService,
    private readonly transactions: TransactionService,
  ) {}

  async execute(message: KnowledgeSnapshotPayload): Promise<void> {
    const businessId = message.business_id;
    const state = await this.snapshots.find(businessId);
    // A later edit queued its own message, which builds the snapshot.
    if (!state || state.isStale(new Date(message.requested_at))) return;

    // Taken before the documents are read, so one edited while this runs is
    // newer than the snapshot: it shows as pending and gets its own.
    const updatedAt = new Date();
    const documents = await this.documents.findByBusiness(businessId);

    // Edits are checked against the cap, but two at once can both pass.
    // Retrying won't shrink it, so this waits for the business's next edit.
    const total = documents.reduce((sum, d) => sum + d.body.sizeBytes, 0);
    if (total > BUSINESS_KNOWLEDGE_MAX_BYTES) {
      await this.snapshots.recordError(businessId, SNAPSHOT_TOO_LARGE_ERROR);
      return;
    }

    try {
      await this.upload(businessId, updatedAt, documents);
      await this.transactions.run(async () => {
        await this.outbox.enqueue(
          {
            type: KNOWLEDGE_UPDATED,
            payload: {
              ...toKnowledgeUpdatedPayload(businessId, updatedAt, documents),
            },
          },
          updatedAt,
        );
        await this.snapshots.recordSent(businessId, updatedAt);
      });
    } catch (error) {
      // The business sees that its agents lag behind; the outbox keeps the
      // real error and retries.
      await this.snapshots.recordError(businessId, SNAPSHOT_SEND_ERROR);
      throw error;
    }
  }

  private async upload(
    businessId: string,
    updatedAt: Date,
    documents: KnowledgeDocumentEntity[],
  ): Promise<void> {
    for (let i = 0; i < documents.length; i += SNAPSHOT_UPLOAD_CONCURRENCY) {
      await Promise.all(
        documents
          .slice(i, i + SNAPSHOT_UPLOAD_CONCURRENCY)
          .map((document) =>
            this.storage.put(
              documentKey(businessId, updatedAt, document.id),
              document.body.content,
              DOCUMENT_CONTENT_TYPE,
            ),
          ),
      );
    }
  }
}
