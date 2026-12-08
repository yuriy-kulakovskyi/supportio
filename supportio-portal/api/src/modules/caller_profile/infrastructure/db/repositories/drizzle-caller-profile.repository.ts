import { and, eq, isNull, desc } from 'drizzle-orm';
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
      )
      .orderBy(desc(callerProfiles.lastCallAt), desc(callerProfiles.id));
    return rows.map(toEntity);
  }

  // Locks the row until the transaction ends, so two calls from the same
  // caller handled at once are counted one after the other, never lost.
  // At most one row: the partial unique index allows one live profile.
  async findLiveByNumber(
    phoneNumber: string,
    businessId: string,
  ): Promise<CallerProfileEntity | null> {
    const [row] = await currentDb(this.db)
      .select()
      .from(callerProfiles)
      .where(
        and(
          eq(callerProfiles.phoneNumber, phoneNumber),
          eq(callerProfiles.businessId, businessId),
          isNull(callerProfiles.deletedAt),
        ),
      )
      .limit(1)
      .for('update');
    return row ? toEntity(row) : null;
  }

  async save(callerProfile: CallerProfileEntity): Promise<void> {
    const row = toRow(callerProfile);
    await currentDb(this.db)
      .insert(callerProfiles)
      .values(row)
      .onConflictDoUpdate({ target: callerProfiles.id, set: row });
  }
}
