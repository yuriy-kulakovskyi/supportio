import { KnowledgeDocumentService } from '@modules/knowledge/application/services/knowledge-document.service';
import { KnowledgeSnapshotService } from '@modules/knowledge/application/services/knowledge-snapshot.service';
import { GetKnowledgeDocumentUseCase } from '@modules/knowledge/application/usecases/get-knowledge-document.usecase';
import { KnowledgeDocumentEntity } from '@modules/knowledge/domain/entities/knowledge-document.entity';
import { KnowledgeDocumentNotFoundError } from '@modules/knowledge/domain/errors/knowledge.errors';
import { InMemoryKnowledgeDocumentRepository } from '@modules/knowledge/tests/fakes/in-memory-knowledge-document.repository';
import { InMemoryKnowledgeSnapshotRepository } from '@modules/knowledge/tests/fakes/in-memory-knowledge-snapshot.repository';

describe('GetKnowledgeDocumentUseCase', () => {
  let documents: InMemoryKnowledgeDocumentRepository;
  let snapshots: InMemoryKnowledgeSnapshotRepository;
  let useCase: GetKnowledgeDocumentUseCase;
  let stored: KnowledgeDocumentEntity;

  beforeEach(async () => {
    documents = new InMemoryKnowledgeDocumentRepository();
    snapshots = new InMemoryKnowledgeSnapshotRepository();
    useCase = new GetKnowledgeDocumentUseCase(
      new KnowledgeDocumentService(documents),
      new KnowledgeSnapshotService(snapshots),
    );
    stored = KnowledgeDocumentEntity.create(
      {
        id: 'doc_1',
        businessId: 'usr_1',
        title: 'FAQ',
        content: 'We open at 9.',
      },
      new Date('2026-12-08T10:00:00Z'),
    );
    await documents.save(stored);
  });

  it('returns the business’s document, pending before anything was sent', async () => {
    await expect(
      useCase.execute({ businessId: 'usr_1', documentId: 'doc_1' }),
    ).resolves.toEqual({ document: stored, syncStatus: 'pending' });
  });

  it('is synced once a snapshot went out after its last change', async () => {
    await snapshots.request('usr_1', new Date('2026-12-08T10:00:00Z'));
    await snapshots.recordSent('usr_1', new Date('2026-12-08T10:00:06Z'));

    const view = await useCase.execute({
      businessId: 'usr_1',
      documentId: 'doc_1',
    });

    expect(view.syncStatus).toBe('synced');
  });

  it.each([
    ['another business', 'usr_2', 'doc_1'],
    ['an unknown id', 'usr_1', 'doc_2'],
  ])('answers 404 for %s', async (_case, businessId, documentId) => {
    await expect(useCase.execute({ businessId, documentId })).rejects.toThrow(
      KnowledgeDocumentNotFoundError,
    );
  });
});
