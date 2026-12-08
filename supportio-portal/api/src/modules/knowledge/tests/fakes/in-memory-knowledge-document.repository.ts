import { KnowledgeDocumentEntity } from '@modules/knowledge/domain/entities/knowledge-document.entity';
import { KnowledgeDocumentRepository } from '@modules/knowledge/infrastructure/repositories/knowledge-document.repository';

export class InMemoryKnowledgeDocumentRepository extends KnowledgeDocumentRepository {
  readonly rows = new Map<string, KnowledgeDocumentEntity>();

  findById(
    id: string,
    businessId: string,
  ): Promise<KnowledgeDocumentEntity | null> {
    const row = this.rows.get(id);
    return Promise.resolve(row && row.businessId === businessId ? row : null);
  }

  totalBytes(businessId: string): Promise<number> {
    let total = 0;
    for (const row of this.rows.values()) {
      if (row.businessId === businessId) total += row.body.sizeBytes;
    }
    return Promise.resolve(total);
  }

  save(document: KnowledgeDocumentEntity): Promise<void> {
    this.rows.set(document.id, document);
    return Promise.resolve();
  }
}
