import { DocumentSyncStatus } from '@modules/knowledge/domain/constants/knowledge.constants';
import { KnowledgeDocumentEntity } from '@modules/knowledge/domain/entities/knowledge-document.entity';
import { DocumentBodyData } from '@modules/knowledge/domain/value_objects/document-body';

export interface NewKnowledgeDocument extends DocumentBodyData {
  id: string;
  businessId: string;
}

// Only what the business wants changed. Absent keeps the current value;
// null clears the source.
export interface KnowledgeDocumentChanges {
  title?: string;
  content?: string;
  source?: string | null;
}

// How the business's knowledge stands with its agents.
export interface KnowledgeStatus {
  // When the agents last got the knowledge; null before the first time.
  lastSnapshotAt: Date | null;
  // Why the latest attempt failed; null once one gets through.
  lastError: string | null;
  // An edit is newer than what the agents have, and is on its way.
  pending: boolean;
}

// A document as the business sees it: with whether its agents have it yet.
export interface KnowledgeDocumentView {
  document: KnowledgeDocumentEntity;
  syncStatus: DocumentSyncStatus;
}
