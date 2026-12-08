import {
  DOCUMENT_MAX_BYTES,
  SOURCE_MAX_LENGTH,
  TITLE_MAX_LENGTH,
} from '@modules/knowledge/domain/constants/knowledge.constants';
import { InvalidKnowledgeDocumentError } from '@modules/knowledge/domain/errors/knowledge.errors';
import {
  DocumentBody,
  DocumentBodyData,
} from '@modules/knowledge/domain/value_objects/document-body';

const body = (overrides: Partial<DocumentBodyData> = {}) =>
  new DocumentBody({
    title: 'FAQ',
    content: '# Opening hours\n\nMon–Fri, 9–18.\n',
    source: 'faq.md',
    ...overrides,
  });

describe('DocumentBody', () => {
  it('trims the title and source, and keeps the content as written', () => {
    const b = body({
      title: '  FAQ ',
      source: ' faq.md ',
      content: '\n  - item\n',
    });

    expect(b.title).toBe('FAQ');
    expect(b.source).toBe('faq.md');
    expect(b.content).toBe('\n  - item\n');
  });

  it('treats a missing or blank source as none', () => {
    expect(body({ source: undefined }).source).toBeNull();
    expect(body({ source: null }).source).toBeNull();
    expect(body({ source: '  ' }).source).toBeNull();
  });

  describe('title', () => {
    it('is required', () => {
      expect(() => body({ title: '  ' })).toThrow(
        InvalidKnowledgeDocumentError,
      );
    });

    it(`takes up to ${TITLE_MAX_LENGTH} characters`, () => {
      expect(body({ title: 'a'.repeat(TITLE_MAX_LENGTH) }).title).toHaveLength(
        TITLE_MAX_LENGTH,
      );
      expect(() => body({ title: 'a'.repeat(TITLE_MAX_LENGTH + 1) })).toThrow(
        InvalidKnowledgeDocumentError,
      );
    });
  });

  it(`takes a source of up to ${SOURCE_MAX_LENGTH} characters`, () => {
    expect(() => body({ source: 'a'.repeat(SOURCE_MAX_LENGTH) })).not.toThrow();
    expect(() => body({ source: 'a'.repeat(SOURCE_MAX_LENGTH + 1) })).toThrow(
      InvalidKnowledgeDocumentError,
    );
  });

  describe('content', () => {
    it('must not be blank', () => {
      expect(() => body({ content: ' \n\t' })).toThrow(
        InvalidKnowledgeDocumentError,
      );
    });

    it('takes up to 2 MB', () => {
      const b = body({ content: 'a'.repeat(DOCUMENT_MAX_BYTES) });

      expect(b.sizeBytes).toBe(DOCUMENT_MAX_BYTES);
      expect(() =>
        body({ content: 'a'.repeat(DOCUMENT_MAX_BYTES + 1) }),
      ).toThrow(InvalidKnowledgeDocumentError);
    });

    it('counts UTF-8 bytes, not characters', () => {
      // Two bytes a letter: just over 2 MB in only ~1M characters.
      const cyrillic = 'я'.repeat(DOCUMENT_MAX_BYTES / 2 + 1);

      expect(() => body({ content: cyrillic })).toThrow(
        InvalidKnowledgeDocumentError,
      );
      expect(
        body({ content: 'я'.repeat(DOCUMENT_MAX_BYTES / 2) }).sizeBytes,
      ).toBe(DOCUMENT_MAX_BYTES);
    });
  });
});
