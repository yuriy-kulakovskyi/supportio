import type {
  KnowledgeDocument,
  KnowledgeDocumentInput,
  KnowledgeStatus,
} from '@shared/api/portal-api.interfaces';
import { request } from '@shared/api/portal-api';

const id = (value: string) => encodeURIComponent(value);

export function getKnowledgeStatus(): Promise<KnowledgeStatus> {
  return request('/knowledge/status');
}

export function listKnowledgeDocuments(): Promise<KnowledgeDocument[]> {
  return request('/knowledge/documents');
}

export function getKnowledgeDocument(
  documentId: string,
): Promise<KnowledgeDocument> {
  return request(`/knowledge/documents/${id(documentId)}`);
}

export function createKnowledgeDocument(
  input: KnowledgeDocumentInput,
): Promise<KnowledgeDocument> {
  return request('/knowledge/documents', {
    method: 'POST',
    data: JSON.stringify(input),
  });
}

export function updateKnowledgeDocument(
  documentId: string,
  changes: Partial<KnowledgeDocumentInput>,
): Promise<KnowledgeDocument> {
  return request(`/knowledge/documents/${id(documentId)}`, {
    method: 'PATCH',
    data: JSON.stringify(changes),
  });
}

export function deleteKnowledgeDocument(
  documentId: string,
): Promise<KnowledgeDocument> {
  return request(`/knowledge/documents/${id(documentId)}`, {
    method: 'DELETE',
  });
}
