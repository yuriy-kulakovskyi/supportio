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

describe('CreateKnowledgeDocumentUseCase', () => {
  let documents: InMemoryKnowledgeDocumentRepository;
  let useCase: CreateKnowledgeDocumentUseCase;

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
    useCase = new CreateKnowledgeDocumentUseCase(
      new KnowledgeDocumentService(documents),
      new KnowledgeSizeService(documents),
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
    });

    it("counts only the business's own documents", async () => {
      await fill('usr_2', BUSINESS_KNOWLEDGE_MAX_BYTES);

      await expect(
        useCase.execute({ businessId: 'usr_1', title: 'FAQ', content: 'x' }),
      ).resolves.toBeDefined();
    });
  });
});
