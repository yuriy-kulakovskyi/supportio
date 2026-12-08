import { KnowledgeDocumentEntity } from '@modules/knowledge/domain/entities/knowledge-document.entity';
import {
  InvalidKnowledgeDocumentError,
  KnowledgeDocumentAlreadyDeletedError,
} from '@modules/knowledge/domain/errors/knowledge.errors';
import { NewKnowledgeDocument } from '@modules/knowledge/domain/interfaces/knowledge.interface';

const NOW = new Date('2026-12-08T10:00:00Z');
const LATER = new Date('2026-12-08T11:00:00Z');

const create = (overrides: Partial<NewKnowledgeDocument> = {}) =>
  KnowledgeDocumentEntity.create(
    {
      id: 'doc_1',
      businessId: 'usr_1',
      title: 'FAQ',
      content: 'We open at 9.',
      source: 'faq.md',
      ...overrides,
    },
    NOW,
  );

describe('KnowledgeDocumentEntity', () => {
  it('is created with both dates set to now', () => {
    const doc = create();

    expect(doc.id).toBe('doc_1');
    expect(doc.businessId).toBe('usr_1');
    expect(doc.body.title).toBe('FAQ');
    expect(doc.body.content).toBe('We open at 9.');
    expect(doc.body.source).toBe('faq.md');
    expect(doc.createdAt).toBe(NOW);
    expect(doc.updatedAt).toBe(NOW);
    expect(doc.deletedAt).toBeNull();
    expect(doc.isDeleted).toBe(false);
  });

  it('rejects an invalid body', () => {
    expect(() => create({ title: '' })).toThrow(InvalidKnowledgeDocumentError);
  });

  describe('update', () => {
    it('changes only the given fields, moves updatedAt and keeps createdAt', () => {
      const doc = create();

      doc.update({ content: 'We open at 10.' }, LATER);

      expect(doc.body.title).toBe('FAQ');
      expect(doc.body.content).toBe('We open at 10.');
      expect(doc.body.source).toBe('faq.md');
      expect(doc.createdAt).toBe(NOW);
      expect(doc.updatedAt).toBe(LATER);
    });

    it('clears the source with null', () => {
      const doc = create();

      doc.update({ source: null }, LATER);

      expect(doc.body.source).toBeNull();
    });

    it('meets the same rules as a create, and changes nothing when it fails', () => {
      const doc = create();

      expect(() => doc.update({ content: '  ' }, LATER)).toThrow(
        InvalidKnowledgeDocumentError,
      );
      expect(doc.body.content).toBe('We open at 9.');
      expect(doc.updatedAt).toBe(NOW);
    });
  });

  describe('delete', () => {
    it('sets deletedAt, moves updatedAt and keeps the content', () => {
      const doc = create();

      doc.delete(LATER);

      expect(doc.deletedAt).toBe(LATER);
      expect(doc.isDeleted).toBe(true);
      expect(doc.updatedAt).toBe(LATER);
      expect(doc.createdAt).toBe(NOW);
      expect(doc.body.content).toBe('We open at 9.');
    });

    it('happens once', () => {
      const doc = create();
      doc.delete(NOW);

      expect(() => doc.delete(LATER)).toThrow(
        KnowledgeDocumentAlreadyDeletedError,
      );
      expect(doc.deletedAt).toBe(NOW);
    });
  });
});
