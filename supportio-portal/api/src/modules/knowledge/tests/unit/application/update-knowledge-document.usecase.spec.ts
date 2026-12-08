import { KnowledgeDocumentService } from '@modules/knowledge/application/services/knowledge-document.service';
import { KnowledgeSizeService } from '@modules/knowledge/application/services/knowledge-size.service';
import { UpdateKnowledgeDocumentUseCase } from '@modules/knowledge/application/usecases/update-knowledge-document.usecase';
import {
  BUSINESS_KNOWLEDGE_MAX_BYTES,
  DOCUMENT_MAX_BYTES,
} from '@modules/knowledge/domain/constants/knowledge.constants';
import { KnowledgeDocumentEntity } from '@modules/knowledge/domain/entities/knowledge-document.entity';
import {
  InvalidKnowledgeDocumentError,
  KnowledgeDocumentNotFoundError,
  KnowledgeTooLargeError,
} from '@modules/knowledge/domain/errors/knowledge.errors';
import { InMemoryKnowledgeDocumentRepository } from '@modules/knowledge/tests/fakes/in-memory-knowledge-document.repository';

const CREATED = new Date('2026-12-08T10:00:00Z');
const NOW = new Date('2026-12-08T11:00:00Z');

describe('UpdateKnowledgeDocumentUseCase', () => {
  let documents: InMemoryKnowledgeDocumentRepository;
  let useCase: UpdateKnowledgeDocumentUseCase;

  const add = async (id: string, content: string) => {
    const document = KnowledgeDocumentEntity.create(
      { id, businessId: 'usr_1', title: id, content, source: `${id}.md` },
      CREATED,
    );
    await documents.save(document);
    return document;
  };

  // Fills the business's knowledge with full-size documents, `bytes` in all.
  const fill = async (bytes: number) => {
    for (let i = 0; bytes > 0; i++) {
      const size = Math.min(bytes, DOCUMENT_MAX_BYTES);
      await add(`filler_${i}`, 'a'.repeat(size));
      bytes -= size;
    }
  };

  beforeEach(async () => {
    jest.useFakeTimers().setSystemTime(NOW);
    documents = new InMemoryKnowledgeDocumentRepository();
    useCase = new UpdateKnowledgeDocumentUseCase(
      new KnowledgeDocumentService(documents),
      new KnowledgeSizeService(documents),
    );
    await add('doc_1', 'We open at 9.');
  });

  afterEach(() => jest.useRealTimers());

  it('changes only the given fields, and keeps createdAt', async () => {
    const updated = await useCase.execute({
      businessId: 'usr_1',
      documentId: 'doc_1',
      changes: { content: 'We open at 10.' },
    });

    expect(documents.rows.get('doc_1')).toBe(updated);
    expect(updated.body.content).toBe('We open at 10.');
    expect(updated.body.title).toBe('doc_1');
    expect(updated.body.source).toBe('doc_1.md');
    expect(updated.createdAt).toEqual(CREATED);
    expect(updated.updatedAt).toEqual(NOW);
  });

  it('clears the source with null', async () => {
    const updated = await useCase.execute({
      businessId: 'usr_1',
      documentId: 'doc_1',
      changes: { source: null },
    });

    expect(updated.body.source).toBeNull();
  });

  it('rejects an invalid change', async () => {
    await expect(
      useCase.execute({
        businessId: 'usr_1',
        documentId: 'doc_1',
        changes: { title: ' ' },
      }),
    ).rejects.toThrow(InvalidKnowledgeDocumentError);
  });

  it.each([
    ['another business', 'usr_2', 'doc_1'],
    ['an unknown id', 'usr_1', 'doc_2'],
  ])('answers 404 for %s', async (_case, businessId, documentId) => {
    await expect(
      useCase.execute({ businessId, documentId, changes: { title: 'x' } }),
    ).rejects.toThrow(KnowledgeDocumentNotFoundError);
  });

  it('answers 404 for a deleted document', async () => {
    const deleted = await add('doc_2', 'Gone.');
    deleted.delete(CREATED);
    await documents.save(deleted);

    await expect(
      useCase.execute({
        businessId: 'usr_1',
        documentId: 'doc_2',
        changes: { title: 'Back' },
      }),
    ).rejects.toThrow(KnowledgeDocumentNotFoundError);
  });

  describe('the 20 MB cap', () => {
    // doc_1 is 13 bytes; the business is filled up to the cap exactly.
    beforeEach(() => fill(BUSINESS_KNOWLEDGE_MAX_BYTES - 13));

    it('counts the new size in place of the old one', async () => {
      // Same size: 13 bytes for 13 bytes.
      await expect(
        useCase.execute({
          businessId: 'usr_1',
          documentId: 'doc_1',
          changes: { content: 'We open at 8.' },
        }),
      ).resolves.toBeDefined();
    });

    it('refuses growth past it, and stores nothing', async () => {
      const save = jest.spyOn(documents, 'save');

      await expect(
        useCase.execute({
          businessId: 'usr_1',
          documentId: 'doc_1',
          changes: { content: 'We open at 10.' },
        }),
      ).rejects.toThrow(KnowledgeTooLargeError);
      // The fake holds the same object the use case changed, so what matters
      // is that it never reached the store.
      expect(save).not.toHaveBeenCalled();
    });

    it('lets a business over it shrink a document', async () => {
      await fill(1); // one byte over, as two racing edits could leave it

      await expect(
        useCase.execute({
          businessId: 'usr_1',
          documentId: 'doc_1',
          changes: { content: 'Open at 9.' },
        }),
      ).resolves.toBeDefined();
    });

    it('lets a title change through at the cap', async () => {
      await expect(
        useCase.execute({
          businessId: 'usr_1',
          documentId: 'doc_1',
          changes: { title: 'Opening hours' },
        }),
      ).resolves.toBeDefined();
    });
  });
});
