import { KnowledgeDocumentEntity } from '@modules/knowledge/domain/entities/knowledge-document.entity';

// The Phase 3 contract's knowledge.updated, without resolved_cases_s3_key:
// businesses don't write resolved cases, those only come from calls.
export const KNOWLEDGE_UPDATED = 'knowledge.updated';

export const DOCUMENT_CONTENT_TYPE = 'text/markdown; charset=utf-8';

export interface KnowledgeUpdatedPayload {
  business_id: string;
  // The engine drops a snapshot no newer than the last one it applied.
  updated_at: string;
  documents: { s3_key: string; title: string; source: string | null }[];
}

// Ids only, never a title: a key built from user input could escape the
// business's prefix. Each snapshot gets its own folder, so the engine never
// reads a half-written mix of two.
export function documentKey(
  businessId: string,
  updatedAt: Date,
  documentId: string,
): string {
  return `${businessId}/${updatedAt.toISOString()}/${documentId}.md`;
}

export function toKnowledgeUpdatedPayload(
  businessId: string,
  updatedAt: Date,
  documents: KnowledgeDocumentEntity[],
): KnowledgeUpdatedPayload {
  return {
    business_id: businessId,
    updated_at: updatedAt.toISOString(),
    documents: documents.map((document) => ({
      s3_key: documentKey(businessId, updatedAt, document.id),
      title: document.body.title,
      source: document.body.source,
    })),
  };
}
