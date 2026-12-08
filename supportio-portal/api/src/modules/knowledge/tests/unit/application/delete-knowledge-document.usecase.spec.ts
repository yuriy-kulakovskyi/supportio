import { KnowledgeDocumentService } from '@modules/knowledge/application/services/knowledge-document.service';
import { DeleteKnowledgeDocumentUseCase } from '@modules/knowledge/application/usecases/delete-knowledge-document.usecase';
import { KnowledgeDocumentEntity } from '@modules/knowledge/domain/entities/knowledge-document.entity';
import { KnowledgeDocumentNotFoundError } from '@modules/knowledge/domain/errors/knowledge.errors';
import { InMemoryKnowledgeDocumentRepository } from '@modules/knowledge/tests/fakes/in-memory-knowledge-document.repository';

const CREATED = new Date('2026-12-08T10:00:00Z');
const NOW = new Date('2026-12-08T11:00:00Z');

import { KNOWLEDGE_SNAPSHOT } from '@modules/knowledge/application/handlers/messages/knowledge-snapshot.message';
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

describe('DeleteKnowledgeDocumentUseCase', () => {
  let documents: InMemoryKnowledgeDocumentRepository;
  let useCase: DeleteKnowledgeDocumentUseCase;
  let snapshots: InMemoryKnowledgeSnapshotRepository;
  let outbox: InMemoryOutboxRepository;

  beforeEach(async () => {
    jest.useFakeTimers().setSystemTime(NOW);
    documents = new InMemoryKnowledgeDocumentRepository();
    snapshots = new InMemoryKnowledgeSnapshotRepository();
    outbox = new InMemoryOutboxRepository();
    useCase = new DeleteKnowledgeDocumentUseCase(
      new KnowledgeDocumentService(documents),
      new KnowledgeSnapshotService(snapshots),
      new OutboxService(outbox),
      new TransactionService(new PassThroughRunner()),
    );
    await documents.save(
      KnowledgeDocumentEntity.create(
        {
          id: 'doc_1',
          businessId: 'usr_1',
          title: 'FAQ',
          content: 'We open at 9.',
        },
        CREATED,
      ),
    );
  });

  afterEach(() => jest.useRealTimers());

  it('soft-deletes the business’s document and returns it', async () => {
    const deleted = await useCase.execute({
      businessId: 'usr_1',
      documentId: 'doc_1',
    });

    expect(deleted.isDeleted).toBe(true);
    expect(deleted.deletedAt).toEqual(NOW);
    expect(deleted.updatedAt).toEqual(NOW);
    // The row stays, content included.
    expect(documents.rows.get('doc_1')?.body.content).toBe('We open at 9.');
  });

  it('takes the document out of the business’s knowledge', async () => {
    await useCase.execute({ businessId: 'usr_1', documentId: 'doc_1' });

    await expect(documents.findById('doc_1', 'usr_1')).resolves.toBeNull();
    await expect(documents.findByBusiness('usr_1')).resolves.toEqual([]);
    // Its bytes are free again for the size cap.
    await expect(documents.totalBytes('usr_1')).resolves.toBe(0);
  });

  it('requests a snapshot without the document', async () => {
    await useCase.execute({ businessId: 'usr_1', documentId: 'doc_1' });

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

  it('answers 404 the second time', async () => {
    await useCase.execute({ businessId: 'usr_1', documentId: 'doc_1' });

    await expect(
      useCase.execute({ businessId: 'usr_1', documentId: 'doc_1' }),
    ).rejects.toThrow(KnowledgeDocumentNotFoundError);
  });

  it.each([
    ['another business', 'usr_2', 'doc_1'],
    ['an unknown id', 'usr_1', 'doc_2'],
  ])(
    'answers 404 for %s, deleting nothing',
    async (_case, businessId, documentId) => {
      await expect(useCase.execute({ businessId, documentId })).rejects.toThrow(
        KnowledgeDocumentNotFoundError,
      );
      expect(documents.rows.get('doc_1')?.isDeleted).toBe(false);
      expect(outbox.rows).toHaveLength(0);
    },
  );
});
