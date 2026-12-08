import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { knowledgeDocuments } from '@drizzle/db/schema';
import { currentDb } from '@drizzle/transaction';
import { KnowledgeDocumentEntity } from '@modules/knowledge/domain/entities/knowledge-document.entity';
import {
  toEntity,
  toRow,
} from '@modules/knowledge/infrastructure/db/mappers/knowledge-document.mapper';
import { KnowledgeDocumentRepository } from '@modules/knowledge/infrastructure/repositories/knowledge-document.repository';

// The id column is a uuid: anything else can't exist, and Postgres would
// reject it with an error instead of finding nothing.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The business's documents that are not deleted: every read but a restore.
function live(businessId: string) {
  return and(
    eq(knowledgeDocuments.businessId, businessId),
    isNull(knowledgeDocuments.deletedAt),
  );
}


export class DrizzleKnowledgeDocumentRepository extends KnowledgeDocumentRepository {
  constructor(private readonly db: NodePgDatabase) {
    super();
  }

  async findById(
    id: string,
    businessId: string,
  ): Promise<KnowledgeDocumentEntity | null> {
    if (!UUID.test(id)) return null;

    const [row] = await currentDb(this.db)
      .select()
      .from(knowledgeDocuments)
      .where(
        and(
          eq(knowledgeDocuments.id, id),
          eq(knowledgeDocuments.businessId, businessId),
          isNull(knowledgeDocuments.deletedAt),
        ),
      )
      .limit(1);
    return row ? toEntity(row) : null;
  }

  async findByBusiness(businessId: string): Promise<KnowledgeDocumentEntity[]> {
    const rows = await currentDb(this.db)
      .select()
      .from(knowledgeDocuments)
      .where(live(businessId))
      // The id breaks ties, so documents created together keep a stable order.
      .orderBy(desc(knowledgeDocuments.createdAt), desc(knowledgeDocuments.id));
    return rows.map(toEntity);
  }

  async totalBytes(businessId: string): Promise<number> {
    // The database is UTF-8, so octet_length matches the domain's count.
    // sum() returns a bigint, which the driver hands over as a string.
    const [{ total }] = await currentDb(this.db)
      .select({
        total: sql<string>`coalesce(sum(octet_length(${knowledgeDocuments.content})), 0)`,
      })
      .from(knowledgeDocuments)
      .where(live(businessId));
    return Number(total);
  }

  async save(document: KnowledgeDocumentEntity): Promise<void> {
    const row = toRow(document);
    await currentDb(this.db)
      .insert(knowledgeDocuments)
      .values(row)
      .onConflictDoUpdate({ target: knowledgeDocuments.id, set: row });
  }
}

