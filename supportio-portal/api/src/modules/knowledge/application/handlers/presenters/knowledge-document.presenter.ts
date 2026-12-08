import { DocumentSyncStatus } from '@modules/knowledge/domain/constants/knowledge.constants';
import { KnowledgeDocumentEntity } from '@modules/knowledge/domain/entities/knowledge-document.entity';

export interface KnowledgeDocumentDto {
  id: string;
  title: string;
  content: string;
  source: string | null;
  sizeBytes: number;
  syncStatus: DocumentSyncStatus;
  createdAt: string;
  updatedAt: string;
}

// A document just created, changed or deleted has not reached the agents
// yet, so it is pending unless a read says otherwise.
export function toKnowledgeDocumentDto(
  document: KnowledgeDocumentEntity,
  syncStatus: DocumentSyncStatus = 'pending',
): KnowledgeDocumentDto {
  return {
    id: document.id,
    title: document.body.title,
    content: document.body.content,
    source: document.body.source,
    sizeBytes: document.body.sizeBytes,
    syncStatus,
    createdAt: document.createdAt.toISOString(),
    updatedAt: document.updatedAt.toISOString(),
  };
}
