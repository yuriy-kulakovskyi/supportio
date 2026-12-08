import { KnowledgeDocumentService } from '@modules/knowledge/application/services/knowledge-document.service';
import { DeleteKnowledgeDocumentUseCase } from '@modules/knowledge/application/usecases/delete-knowledge-document.usecase';
import { KnowledgeDocumentEntity } from '@modules/knowledge/domain/entities/knowledge-document.entity';
import { KnowledgeDocumentNotFoundError } from '@modules/knowledge/domain/errors/knowledge.errors';
import { InMemoryKnowledgeDocumentRepository } from '@modules/knowledge/tests/fakes/in-memory-knowledge-document.repository';

const CREATED = new Date('2026-12-08T10:00:00Z');
const NOW = new Date('2026-12-08T11:00:00Z');

describe('DeleteKnowledgeDocumentUseCase', () => {
  let documents: InMemoryKnowledgeDocumentRepository;
  let useCase: DeleteKnowledgeDocumentUseCase;

  beforeEach(async () => {
    jest.useFakeTimers().setSystemTime(NOW);
    documents = new InMemoryKnowledgeDocumentRepository();
    useCase = new DeleteKnowledgeDocumentUseCase(
      new KnowledgeDocumentService(documents),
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
    },
  );
});
