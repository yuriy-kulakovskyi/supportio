import { KnowledgeDocumentEntity } from '@modules/knowledge/domain/entities/knowledge-document.entity';

export interface KnowledgeDocumentDto {
  id: string;
  title: string;
  content: string;
  source: string | null;
  sizeBytes: number;
  createdAt: string;
  updatedAt: string;
}

export function toKnowledgeDocumentDto(
  document: KnowledgeDocumentEntity,
): KnowledgeDocumentDto {
  return {
    id: document.id,
    title: document.body.title,
    content: document.body.content,
    source: document.body.source,
    sizeBytes: document.body.sizeBytes,
    createdAt: document.createdAt.toISOString(),
    updatedAt: document.updatedAt.toISOString(),
  };
}
