import { and, desc, eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { publishableKeys } from '@drizzle/db/schema';
import { currentDb } from '@drizzle/transaction';
import { PublishableKeyEntity } from '@modules/publishable_key/domain/entities/publishable-key.entity';
import {
  toEntity,
  toRow,
} from '@modules/publishable_key/infrastructure/db/mappers/publishable-key.mapper';
import { PublishableKeyRepository } from '@modules/publishable_key/infrastructure/repositories/publishable-key.repository';

// The id column is a uuid: anything else can't exist, and Postgres would
// reject it with an error instead of finding nothing.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class DrizzlePublishableKeyRepository extends PublishableKeyRepository {
  constructor(private readonly db: NodePgDatabase) {
    super();
  }

  async findById(
    id: string,
    businessId: string,
  ): Promise<PublishableKeyEntity | null> {
    if (!UUID.test(id)) return null;

    const [row] = await currentDb(this.db)
      .select()
      .from(publishableKeys)
      .where(
        and(
          eq(publishableKeys.id, id),
          eq(publishableKeys.businessId, businessId),
        ),
      )
      .limit(1);
    return row ? toEntity(row) : null;
  }

  async findByKey(key: string): Promise<PublishableKeyEntity | null> {
    const [row] = await currentDb(this.db)
      .select()
      .from(publishableKeys)
      .where(eq(publishableKeys.key, key))
      .limit(1);
    return row ? toEntity(row) : null;
  }

  async findByBusiness(businessId: string): Promise<PublishableKeyEntity[]> {
    const rows = await currentDb(this.db)
      .select()
      .from(publishableKeys)
      .where(eq(publishableKeys.businessId, businessId))
      .orderBy(desc(publishableKeys.createdAt), desc(publishableKeys.id));
    return rows.map(toEntity);
  }

  async save(key: PublishableKeyEntity): Promise<void> {
    await currentDb(this.db)
      .insert(publishableKeys)
      .values(toRow(key))
      .onConflictDoUpdate({ target: publishableKeys.id, set: toRow(key) });
  }
}
