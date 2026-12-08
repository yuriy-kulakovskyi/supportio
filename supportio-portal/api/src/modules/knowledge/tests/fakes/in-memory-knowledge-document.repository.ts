import { KnowledgeDocumentEntity } from '@modules/knowledge/domain/entities/knowledge-document.entity';
import { KnowledgeDocumentRepository } from '@modules/knowledge/infrastructure/repositories/knowledge-document.repository';

export class InMemoryKnowledgeDocumentRepository extends KnowledgeDocumentRepository {
  readonly rows = new Map<string, KnowledgeDocumentEntity>();

  findById(
    id: string,
    businessId: string,
  ): Promise<KnowledgeDocumentEntity | null> {
    const row = this.rows.get(id);
    const live = row && row.businessId === businessId && !row.isDeleted;
    return Promise.resolve(live ? row : null);
  }

  findByBusiness(businessId: string): Promise<KnowledgeDocumentEntity[]> {
    const live = [...this.rows.values()]
      .filter((row) => row.businessId === businessId && !row.isDeleted)
      .sort(
        (a, b) =>
          b.createdAt.getTime() - a.createdAt.getTime() ||
          b.id.localeCompare(a.id),
      );
    return Promise.resolve(live);
  }

  totalBytes(businessId: string): Promise<number> {
    let total = 0;
    for (const row of this.rows.values()) {
      if (row.businessId === businessId && !row.isDeleted) {
        total += row.body.sizeBytes;
      }
    }
    return Promise.resolve(total);
  }

  save(document: KnowledgeDocumentEntity): Promise<void> {
    this.rows.set(document.id, document);
    return Promise.resolve();
  }
}
