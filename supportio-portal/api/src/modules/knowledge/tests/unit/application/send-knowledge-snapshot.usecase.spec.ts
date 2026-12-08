import { knowledgeSnapshotMessage } from '@modules/knowledge/application/handlers/messages/knowledge-snapshot.message';
import { KNOWLEDGE_UPDATED } from '@modules/knowledge/application/handlers/messages/knowledge-updated.message';
import { KnowledgeDocumentService } from '@modules/knowledge/application/services/knowledge-document.service';
import { KnowledgeSnapshotService } from '@modules/knowledge/application/services/knowledge-snapshot.service';
import { SendKnowledgeSnapshotUseCase } from '@modules/knowledge/application/usecases/send-knowledge-snapshot.usecase';
import {
  DOCUMENT_MAX_BYTES,
  SNAPSHOT_SEND_ERROR,
  SNAPSHOT_TOO_LARGE_ERROR,
  SNAPSHOT_UPLOAD_CONCURRENCY,
} from '@modules/knowledge/domain/constants/knowledge.constants';
import { KnowledgeDocumentEntity } from '@modules/knowledge/domain/entities/knowledge-document.entity';
import { InMemoryKnowledgeDocumentRepository } from '@modules/knowledge/tests/fakes/in-memory-knowledge-document.repository';
import { InMemoryKnowledgeSnapshotRepository } from '@modules/knowledge/tests/fakes/in-memory-knowledge-snapshot.repository';
import { KnowledgeSnapshotPayload } from '@modules/knowledge/application/handlers/messages/knowledge-snapshot.message';
import { ObjectStorageService } from '@modules/messaging/application/services/object-storage.service';
import { OutboxService } from '@modules/messaging/application/services/outbox.service';
import { InMemoryObjectStorageRepository } from '@modules/messaging/tests/fakes/in-memory-object-storage.repository';
import { InMemoryOutboxRepository } from '@modules/messaging/tests/fakes/in-memory-outbox.repository';
import { TransactionRunner } from '@shared/transactions/transaction-runner';
import { TransactionService } from '@shared/transactions/transaction.service';

class PassThroughRunner extends TransactionRunner {
  run<T>(work: () => Promise<T>): Promise<T> {
    return work();
  }
}

// Counts the puts still running, to see how many run at once.
class CountingStorage extends InMemoryObjectStorageRepository {
  private inFlight = 0;
  most = 0;

  async put(key: string, body: string, contentType: string): Promise<void> {
    this.most = Math.max(this.most, ++this.inFlight);
    await Promise.resolve();
    await super.put(key, body, contentType);
    this.inFlight--;
  }
}

const EDITED = new Date('2026-12-08T10:00:00.000Z');
const NOW = new Date('2026-12-08T10:00:05.000Z');
const STAMP = NOW.toISOString();

describe('SendKnowledgeSnapshotUseCase', () => {
  let documents: InMemoryKnowledgeDocumentRepository;
  let snapshots: InMemoryKnowledgeSnapshotRepository;
  let storage: InMemoryObjectStorageRepository;
  let outbox: InMemoryOutboxRepository;
  let useCase: SendKnowledgeSnapshotUseCase;

  const add = async (id: string, content: string, businessId = 'usr_1') => {
    const document = KnowledgeDocumentEntity.create(
      { id, businessId, title: `Title ${id}`, content, source: `${id}.md` },
      EDITED,
    );
    await documents.save(document);
    return document;
  };

  // What an edit at `at` queues: the request and its message's payload.
  const edit = async (at: Date): Promise<KnowledgeSnapshotPayload> => {
    await snapshots.request('usr_1', at);
    return knowledgeSnapshotMessage('usr_1', at)
      .payload as unknown as KnowledgeSnapshotPayload;
  };

  const sent = () => outbox.rows.filter((m) => m.type === KNOWLEDGE_UPDATED);

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(NOW);
    documents = new InMemoryKnowledgeDocumentRepository();
    snapshots = new InMemoryKnowledgeSnapshotRepository();
    storage = new InMemoryObjectStorageRepository();
    outbox = new InMemoryOutboxRepository();
    useCase = new SendKnowledgeSnapshotUseCase(
      new KnowledgeSnapshotService(snapshots),
      new KnowledgeDocumentService(documents),
      new ObjectStorageService(storage),
      new OutboxService(outbox),
      new TransactionService(new PassThroughRunner()),
    );
  });

  afterEach(() => jest.useRealTimers());

  it('uploads every live document and sends knowledge.updated naming them', async () => {
    await add('doc_1', '# FAQ\nМи відкриті з 9.');
    await add('doc_2', 'Prices.');
    const deleted = await add('doc_3', 'Old.');
    deleted.delete(EDITED);
    await documents.save(deleted);
    await add('doc_4', 'Not ours.', 'usr_2');

    await useCase.execute(await edit(EDITED));

    expect([...storage.objects.keys()].sort()).toEqual([
      `usr_1/${STAMP}/doc_1.md`,
      `usr_1/${STAMP}/doc_2.md`,
    ]);
    expect(storage.objects.get(`usr_1/${STAMP}/doc_1.md`)).toEqual({
      body: '# FAQ\nМи відкриті з 9.',
      contentType: 'text/markdown; charset=utf-8',
    });

    expect(sent()).toHaveLength(1);
    const payload = sent()[0].payload as {
      business_id: string;
      updated_at: string;
      documents: { s3_key: string }[];
    };
    expect(payload.business_id).toBe('usr_1');
    expect(payload.updated_at).toBe(STAMP);
    expect(payload.documents.map((d) => d.s3_key).sort()).toEqual([
      `usr_1/${STAMP}/doc_1.md`,
      `usr_1/${STAMP}/doc_2.md`,
    ]);

    const state = await snapshots.find('usr_1');
    expect(state?.lastSnapshotAt).toEqual(NOW);
    expect(state?.lastError).toBeNull();
  });

  it('sends an empty snapshot once the last document is gone', async () => {
    await useCase.execute(await edit(EDITED));

    expect(storage.objects.size).toBe(0);
    expect(sent()).toHaveLength(1);
    expect(sent()[0].payload).toMatchObject({ documents: [] });
  });

  it('uploads in batches, so no more than a few puts are in flight', async () => {
    for (let i = 0; i < SNAPSHOT_UPLOAD_CONCURRENCY * 2 + 1; i++) {
      await add(`doc_${i}`, 'x');
    }
    const counting = new CountingStorage();
    useCase = new SendKnowledgeSnapshotUseCase(
      new KnowledgeSnapshotService(snapshots),
      new KnowledgeDocumentService(documents),
      new ObjectStorageService(counting),
      new OutboxService(outbox),
      new TransactionService(new PassThroughRunner()),
    );

    await useCase.execute(await edit(EDITED));

    expect(counting.objects.size).toBe(SNAPSHOT_UPLOAD_CONCURRENCY * 2 + 1);
    expect(counting.most).toBe(SNAPSHOT_UPLOAD_CONCURRENCY);
  });

  describe('a burst of edits', () => {
    it('skips every message but the latest one', async () => {
      await add('doc_1', 'x');
      const first = await edit(new Date('2026-12-08T10:00:01.000Z'));
      const second = await edit(new Date('2026-12-08T10:00:02.000Z'));

      await useCase.execute(first);
      expect(storage.objects.size).toBe(0);
      expect(sent()).toHaveLength(0);

      await useCase.execute(second);
      expect(sent()).toHaveLength(1);
    });

    it('ignores a message for a business that never asked', async () => {
      await useCase.execute({
        business_id: 'usr_1',
        requested_at: EDITED.toISOString(),
      });

      expect(sent()).toHaveLength(0);
      await expect(snapshots.find('usr_1')).resolves.toBeNull();
    });
  });

  it('refuses a snapshot over 20 MB before uploading anything, without a retry', async () => {
    // Eleven full documents: 22 MB, as two edits racing past the cap could leave.
    for (let i = 0; i < 11; i++)
      await add(`doc_${i}`, 'a'.repeat(DOCUMENT_MAX_BYTES));

    await expect(useCase.execute(await edit(EDITED))).resolves.toBeUndefined();

    expect(storage.objects.size).toBe(0);
    expect(sent()).toHaveLength(0);
    const state = await snapshots.find('usr_1');
    expect(state?.lastError).toBe(SNAPSHOT_TOO_LARGE_ERROR);
    expect(state?.lastSnapshotAt).toBeNull();
  });

  it('records a failed upload for the business and rethrows, so the outbox retries', async () => {
    await add('doc_1', 'x');
    storage.failWith = new Error(
      'AccessDenied: arn:aws:s3:::supportio-knowledge-123',
    );

    await expect(useCase.execute(await edit(EDITED))).rejects.toThrow(
      'AccessDenied',
    );

    expect(sent()).toHaveLength(0);
    const state = await snapshots.find('usr_1');
    // Generic: the business never sees bucket names or AWS details.
    expect(state?.lastError).toBe(SNAPSHOT_SEND_ERROR);
    expect(state?.lastSnapshotAt).toBeNull();
  });

  it('clears the error once a retry gets through', async () => {
    await add('doc_1', 'x');
    const message = await edit(EDITED);
    storage.failWith = new Error('Timeout');
    await expect(useCase.execute(message)).rejects.toThrow();

    storage.failWith = null;
    await useCase.execute(message);

    const state = await snapshots.find('usr_1');
    expect(state?.lastError).toBeNull();
    expect(state?.lastSnapshotAt).toEqual(NOW);
    expect(sent()).toHaveLength(1);
  });
});
