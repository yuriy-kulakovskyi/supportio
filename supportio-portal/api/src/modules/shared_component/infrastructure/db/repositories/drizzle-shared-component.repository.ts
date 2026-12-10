import { and, desc, eq, isNull } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { sharedComponents } from '@drizzle/db/schema';
import { currentDb } from '@drizzle/transaction';
import { SharedComponentEntity } from '@modules/shared_component/domain/entities/shared-component.entity';
import {
  toEntity,
  toRow,
} from '@modules/shared_component/infrastructure/db/mappers/shared-component.mapper';
import { SharedComponentRepository } from '@modules/shared_component/infrastructure/repositories/shared-component.repository';

// The id column is a uuid: anything else can't exist, and Postgres would
// reject it with an error instead of finding nothing.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class DrizzleSharedComponentRepository extends SharedComponentRepository {
  constructor(private readonly db: NodePgDatabase) {
    super();
  }

  async findById(
    id: string,
    businessId: string,
  ): Promise<SharedComponentEntity | null> {
    if (!UUID.test(id)) return null;

    const [row] = await currentDb(this.db)
      .select()
      .from(sharedComponents)
      .where(
        and(
          eq(sharedComponents.id, id),
          eq(sharedComponents.businessId, businessId),
          isNull(sharedComponents.revokedAt),
        ),
      )
      .limit(1);
    return row ? toEntity(row) : null;
  }

  async findByPublicId(
    publicId: string,
  ): Promise<SharedComponentEntity | null> {
    const [row] = await currentDb(this.db)
      .select()
      .from(sharedComponents)
      .where(eq(sharedComponents.publicId, publicId))
      .limit(1);
    return row ? toEntity(row) : null;
  }

  async findByBusiness(businessId: string): Promise<SharedComponentEntity[]> {
    const rows = await currentDb(this.db)
      .select()
      .from(sharedComponents)
      .where(
        and(
          eq(sharedComponents.businessId, businessId),
          isNull(sharedComponents.revokedAt),
        ),
      )
      // The id breaks ties, so components created together keep their order.
      .orderBy(desc(sharedComponents.createdAt), desc(sharedComponents.id));
    return rows.map(toEntity);
  }

  async save(component: SharedComponentEntity): Promise<void> {
    await currentDb(this.db)
      .insert(sharedComponents)
      .values(toRow(component))
      .onConflictDoUpdate({
        target: sharedComponents.id,
        set: toRow(component),
      });
  }
}
