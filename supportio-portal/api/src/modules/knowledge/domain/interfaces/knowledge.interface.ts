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
