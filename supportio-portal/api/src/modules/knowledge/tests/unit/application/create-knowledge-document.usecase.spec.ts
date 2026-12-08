import { KnowledgeDocumentService } from '@modules/knowledge/application/services/knowledge-document.service';
import { KnowledgeSizeService } from '@modules/knowledge/application/services/knowledge-size.service';
import { CreateKnowledgeDocumentUseCase } from '@modules/knowledge/application/usecases/create-knowledge-document.usecase';
import {
  BUSINESS_KNOWLEDGE_MAX_BYTES,
  DOCUMENT_MAX_BYTES,
} from '@modules/knowledge/domain/constants/knowledge.constants';
import { KnowledgeDocumentEntity } from '@modules/knowledge/domain/entities/knowledge-document.entity';
import {
  InvalidKnowledgeDocumentError,
  KnowledgeTooLargeError,
} from '@modules/knowledge/domain/errors/knowledge.errors';
import { InMemoryKnowledgeDocumentRepository } from '@modules/knowledge/tests/fakes/in-memory-knowledge-document.repository';

const NOW = new Date('2026-12-08T10:00:00Z');

import {
  KNOWLEDGE_SNAPSHOT,
  KnowledgeSnapshotPayload,
} from '@modules/knowledge/application/handlers/messages/knowledge-snapshot.message';
import { KNOWLEDGE_UPDATED } from '@modules/knowledge/application/handlers/messages/knowledge-updated.message';
import { SendKnowledgeSnapshotUseCase } from '@modules/knowledge/application/usecases/send-knowledge-snapshot.usecase';
import { ObjectStorageService } from '@modules/messaging/application/services/object-storage.service';
import { InMemoryObjectStorageRepository } from '@modules/messaging/tests/fakes/in-memory-object-storage.repository';
import { KnowledgeSnapshotService } from '@modules/knowledge/application/services/knowledge-snapshot.service';
import { InMemoryKnowledgeSnapshotRepository } from '@modules/knowledge/tests/fakes/in-memory-knowledge-snapshot.repository';
import { OutboxService } from '@modules/messaging/application/services/outbox.service';
import { InMemoryOutboxRepository } from '@modules/messaging/tests/fakes/in-memory-outbox.repository';
import { TransactionRunner } from '@shared/transactions/transaction-runner';
import { TransactionService } from '@shared/transactions/transaction.service';

class PassThroughRunner extends TransactionRunner {
  run<T>(work: () => Promise<T>): Promise<T> {
    return work();
  }
}

describe('CreateKnowledgeDocumentUseCase', () => {
  let documents: InMemoryKnowledgeDocumentRepository;
  let useCase: CreateKnowledgeDocumentUseCase;
  let snapshots: InMemoryKnowledgeSnapshotRepository;
  let outbox: InMemoryOutboxRepository;

  // Fills the business's knowledge up to `bytes` with full-size documents.
  const fill = async (businessId: string, bytes: number) => {
    for (let i = 0; bytes > 0; i++) {
      const size = Math.min(bytes, DOCUMENT_MAX_BYTES);
      await documents.save(
        KnowledgeDocumentEntity.create(
          {
            id: `${businessId}_doc_${i}`,
            businessId,
            title: `Part ${i}`,
            content: 'a'.repeat(size),
          },
          NOW,
        ),
      );
      bytes -= size;
    }
  };

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(NOW);
    documents = new InMemoryKnowledgeDocumentRepository();
    snapshots = new InMemoryKnowledgeSnapshotRepository();
    outbox = new InMemoryOutboxRepository();
    useCase = new CreateKnowledgeDocumentUseCase(
      new KnowledgeDocumentService(documents),
      new KnowledgeSizeService(documents),
      new KnowledgeSnapshotService(snapshots),
      new OutboxService(outbox),
      new TransactionService(new PassThroughRunner()),
    );
  });

  afterEach(() => jest.useRealTimers());

  it('stores the document for the business, created now', async () => {
    const document = await useCase.execute({
      businessId: 'usr_1',
      title: 'FAQ',
      content: 'We open at 9.',
      source: 'faq.md',
    });

    expect(documents.rows.get(document.id)).toBe(document);
    expect(document.businessId).toBe('usr_1');
    expect(document.body.title).toBe('FAQ');
    expect(document.createdAt).toEqual(NOW);
    expect(document.updatedAt).toEqual(NOW);
  });

  it('rejects an invalid document without storing it', async () => {
    await expect(
      useCase.execute({ businessId: 'usr_1', title: ' ', content: 'x' }),
    ).rejects.toThrow(InvalidKnowledgeDocumentError);
    expect(documents.rows.size).toBe(0);
    expect(outbox.rows).toHaveLength(0);
    await expect(snapshots.find('usr_1')).resolves.toBeNull();
  });

  it('requests a snapshot with the new document', async () => {
    await useCase.execute({ businessId: 'usr_1', title: 'FAQ', content: 'x' });

    const requested = outbox.rows.filter((m) => m.type === KNOWLEDGE_SNAPSHOT);
    expect(requested).toHaveLength(1);
    expect(requested[0].payload).toEqual({
      business_id: 'usr_1',
      requested_at: NOW.toISOString(),
    });
    // Waits, so the edits of a burst collapse into one snapshot.
    expect(requested[0].availableAt).toEqual(new Date(NOW.getTime() + 5_000));
    expect((await snapshots.find('usr_1'))?.requestedAt).toEqual(NOW);
  });

  describe('the 20 MB cap', () => {
    it('takes a document that fills it exactly', async () => {
      await fill('usr_1', BUSINESS_KNOWLEDGE_MAX_BYTES - 10);

      await expect(
        useCase.execute({
          businessId: 'usr_1',
          title: 'Last',
          content: 'a'.repeat(10),
        }),
      ).resolves.toBeDefined();
    });

    it('refuses a document that would pass it, without storing it', async () => {
      await fill('usr_1', BUSINESS_KNOWLEDGE_MAX_BYTES - 10);
      const before = documents.rows.size;

      await expect(
        useCase.execute({
          businessId: 'usr_1',
          title: 'One too many',
          content: 'a'.repeat(11),
        }),
      ).rejects.toThrow(KnowledgeTooLargeError);
      expect(documents.rows.size).toBe(before);
      expect(outbox.rows).toHaveLength(0);
    });

    it("counts only the business's own documents", async () => {
      await fill('usr_2', BUSINESS_KNOWLEDGE_MAX_BYTES);

      await expect(
        useCase.execute({ businessId: 'usr_1', title: 'FAQ', content: 'x' }),
      ).resolves.toBeDefined();
    });
  });

  it('sends one snapshot for ten quick edits: every message but the last is stale', async () => {
    for (let i = 0; i < 10; i++) {
      jest.setSystemTime(new Date(NOW.getTime() + i * 1_000));
      await useCase.execute({
        businessId: 'usr_1',
        title: `Part ${i}`,
        content: `Text ${i}`,
      });
    }
    const queued = outbox.rows.filter((m) => m.type === KNOWLEDGE_SNAPSHOT);
    expect(queued).toHaveLength(10);

    // The relay runs them in order once they are due.
    const storage = new InMemoryObjectStorageRepository();
    const send = new SendKnowledgeSnapshotUseCase(
      new KnowledgeSnapshotService(snapshots),
      new KnowledgeDocumentService(documents),
      new ObjectStorageService(storage),
      new OutboxService(outbox),
      new TransactionService(new PassThroughRunner()),
    );
    for (const message of queued) {
      await send.execute(
        message.payload as unknown as KnowledgeSnapshotPayload,
      );
    }

    const updates = outbox.rows.filter((m) => m.type === KNOWLEDGE_UPDATED);
    expect(updates).toHaveLength(1);
    expect(updates[0].payload).toMatchObject({
      documents: expect.arrayContaining([
        expect.objectContaining({ title: 'Part 0' }),
        expect.objectContaining({ title: 'Part 9' }),
      ]) as unknown,
    });
    expect(storage.objects.size).toBe(10);
  });
});
