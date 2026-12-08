import {
  documentKey,
  toKnowledgeUpdatedPayload,
} from '@modules/knowledge/application/handlers/messages/knowledge-updated.message';
import { KnowledgeDocumentEntity } from '@modules/knowledge/domain/entities/knowledge-document.entity';

const UPDATED_AT = new Date('2026-12-08T10:00:00.000Z');

const doc = (id: string, title: string, source: string | null) =>
  KnowledgeDocumentEntity.create(
    { id, businessId: 'usr_1', title, content: 'x', source },
    UPDATED_AT,
  );

describe('knowledge.updated', () => {
  it('keys a document by business, snapshot time and id', () => {
    expect(documentKey('usr_1', UPDATED_AT, 'doc_1')).toBe(
      'usr_1/2026-12-08T10:00:00.000Z/doc_1.md',
    );
  });

  it('matches the Phase 3 contract, without resolved cases', () => {
    const payload = toKnowledgeUpdatedPayload('usr_1', UPDATED_AT, [
      doc('doc_1', 'FAQ', 'faq.md'),
      doc('doc_2', '../../etc/passwd', null),
    ]);

    expect(payload).toEqual({
      business_id: 'usr_1',
      updated_at: '2026-12-08T10:00:00.000Z',
      documents: [
        {
          s3_key: 'usr_1/2026-12-08T10:00:00.000Z/doc_1.md',
          title: 'FAQ',
          source: 'faq.md',
        },
        // A title never reaches the key.
        {
          s3_key: 'usr_1/2026-12-08T10:00:00.000Z/doc_2.md',
          title: '../../etc/passwd',
          source: null,
        },
      ],
    });
    expect(payload).not.toHaveProperty('resolved_cases_s3_key');
  });

  it('is an empty list for a business without documents, so the engine clears its knowledge', () => {
    expect(
      toKnowledgeUpdatedPayload('usr_1', UPDATED_AT, []).documents,
    ).toEqual([]);
  });
});
