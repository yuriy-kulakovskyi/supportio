import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { and, desc, eq, ilike, isNull, like, lt, or, SQL } from 'drizzle-orm';

import { callerProfiles } from '@drizzle/db/schema';
import { currentDb } from '@drizzle/transaction';
import { UUID_PATTERN } from '@modules/caller_profile/domain/constants/caller-profile.constants';
import { CallerProfileEntity } from '@modules/caller_profile/domain/entities/caller-profile.entity';
import { CallerProfilePageQuery } from '@modules/caller_profile/domain/interfaces/caller-profile.interface';
import {
  toEntity,
  toRow,
} from '@modules/caller_profile/infrastructure/db/mappers/caller-profile.mapper';
import { CallerProfileRepository } from '@modules/caller_profile/infrastructure/repositories/caller-profile.repository';

// The business's text is matched literally, not as a LIKE pattern.
const escapeLike = (text: string) => text.replace(/[\\%_]/g, '\\$&');

export class DrizzleCallerProfileRepository extends CallerProfileRepository {
  constructor(private readonly db: NodePgDatabase) {
    super();
  }

  async findById(
    id: string,
    businessId: string,
  ): Promise<CallerProfileEntity | null> {
    // An id from the URL that isn't a UUID would fail the query (500)
    // instead of finding nothing (404).
    if (!UUID_PATTERN.test(id)) return null;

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

  async findPage(
    query: CallerProfilePageQuery,
  ): Promise<CallerProfileEntity[]> {
    const conditions: (SQL | undefined)[] = [
      eq(callerProfiles.businessId, query.businessId),
      isNull(callerProfiles.deletedAt),
    ];

    if (query.search) {
      const { text, numberDigits } = query.search;
      conditions.push(
        or(
          ilike(callerProfiles.name, `%${escapeLike(text)}%`),
          numberDigits
            ? like(callerProfiles.phoneNumber, `%${numberDigits}`)
            : undefined,
        ),
      );
    }

    if (query.after) {
      const { lastCallAt, id } = query.after;
      conditions.push(
        or(
          lt(callerProfiles.lastCallAt, lastCallAt),
          and(
            eq(callerProfiles.lastCallAt, lastCallAt),
            lt(callerProfiles.id, id),
          ),
        ),
      );
    }

    const rows = await currentDb(this.db)
      .select()
      .from(callerProfiles)
      .where(and(...conditions))
      .orderBy(desc(callerProfiles.lastCallAt), desc(callerProfiles.id))
      .limit(query.limit);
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
