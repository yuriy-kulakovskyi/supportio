import { and, eq, isNull } from 'drizzle-orm';
import { CallerProfileRepository } from '@modules/caller_profile/infrastructure/repositories/caller-profile.repository';
import {
  toEntity,
  toRow,
} from '@modules/caller_profile/infrastructure/db/mappers/caller-profile.mapper';
import { CallerProfileEntity } from '@modules/caller_profile/domain/entities/caller-profile.entity';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { callerProfiles } from '@drizzle/db/schema';
import { currentDb } from '@drizzle/transaction';

export class DrizzleCallerProfileRepository extends CallerProfileRepository {
  constructor(private readonly db: NodePgDatabase) {
    super();
  }

  async findById(
    id: string,
    businessId: string,
  ): Promise<CallerProfileEntity | null> {
    const [row] = await currentDb(this.db)
      .select()
      .from(callerProfiles)
      .where(
        and(
          eq(callerProfiles.id, id),
          eq(callerProfiles.businessId, businessId),
          isNull(callerProfiles.deletedAt),
        ),
      )
      .limit(1);
    return row ? toEntity(row) : null;
  }

  async findByBusiness(businessId: string): Promise<CallerProfileEntity[]> {
    const rows = await currentDb(this.db)
      .select()
      .from(callerProfiles)
      .where(
        and(
          eq(callerProfiles.businessId, businessId),
          isNull(callerProfiles.deletedAt),
        ),
      );
    return rows.map(toEntity);
  }

  async save(callerProfile: CallerProfileEntity): Promise<void> {
    const row = toRow(callerProfile);
    await currentDb(this.db)
      .insert(callerProfiles)
      .values(row)
      .onConflictDoUpdate({ target: callerProfiles.id, set: row });
  }
}
