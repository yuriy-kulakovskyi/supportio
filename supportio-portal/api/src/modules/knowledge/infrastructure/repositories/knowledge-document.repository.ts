import { KnowledgeDocumentEntity } from '@modules/knowledge/domain/entities/knowledge-document.entity';

export abstract class KnowledgeDocumentRepository {
  // Scoped to the business, so another business's document is simply not
  // found and ids can't be probed.
  abstract findById(
    id: string,
    businessId: string,
  ): Promise<KnowledgeDocumentEntity | null>;

  // The UTF-8 size of all the business's documents, counted by the database
  // so no content is loaded for it.
  abstract totalBytes(businessId: string): Promise<number>;

  // Creates or updates the document.
  abstract save(document: KnowledgeDocumentEntity): Promise<void>;
}
