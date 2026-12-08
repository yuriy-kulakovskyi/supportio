import { KnowledgeDocumentEntity } from '@modules/knowledge/domain/entities/knowledge-document.entity';

export abstract class KnowledgeDocumentRepository {
  // Scoped to the business, so another business's document is simply not
  // found and ids can't be probed. Deleted documents are not found either.
  abstract findById(
    id: string,
    businessId: string,
  ): Promise<KnowledgeDocumentEntity | null>;

  // The UTF-8 size of the business's live documents, counted by the database
  // so no content is loaded for it. Deleted ones no longer count.
  abstract totalBytes(businessId: string): Promise<number>;

  // The business's live documents, newest first.
  abstract findByBusiness(
    businessId: string,
  ): Promise<KnowledgeDocumentEntity[]>;

  // Creates or updates the document.
  abstract save(document: KnowledgeDocumentEntity): Promise<void>;
}
