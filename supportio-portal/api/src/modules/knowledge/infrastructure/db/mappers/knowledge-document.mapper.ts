import { knowledgeDocuments } from '@drizzle/db/schema';
import { KnowledgeDocumentEntity } from '@modules/knowledge/domain/entities/knowledge-document.entity';
import { DocumentBody } from '@modules/knowledge/domain/value_objects/document-body';

export type KnowledgeDocumentRow = typeof knowledgeDocuments.$inferSelect;

export function toEntity(row: KnowledgeDocumentRow): KnowledgeDocumentEntity {
  return new KnowledgeDocumentEntity(
    row.id,
    row.businessId,
    new DocumentBody({
      title: row.title,
      content: row.content,
      source: row.source,
    }),
    row.createdAt,
    row.updatedAt,
    row.deletedAt,
  );
}

export function toRow(document: KnowledgeDocumentEntity): KnowledgeDocumentRow {
  return {
    id: document.id,
    businessId: document.businessId,
    title: document.body.title,
    content: document.body.content,
    source: document.body.source,
    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
    deletedAt: document.deletedAt,
  };
}
