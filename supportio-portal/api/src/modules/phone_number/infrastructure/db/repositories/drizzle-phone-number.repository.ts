import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';

import { agents, phoneNumbers } from '@drizzle/db/schema';
import { PhoneNumberEntity } from '@modules/phone_number/domain/entities/phone-number.entity';
import {
  toEntity,
  toRow,
} from '@modules/phone_number/infrastructure/db/mappers/phone-number.mapper';
import {
  NumberLock,
  PhoneNumberRepository,
} from '@modules/phone_number/infrastructure/repositories/phone-number.repository';

// The id column is a uuid: anything else can't exist, and Postgres would
// reject it with an error instead of finding nothing.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Prefixed so these advisory locks can't collide with locks other modules take.
const LOCK_KEY = `hashtextextended('phone_number:' || $1, 0)`;

export class DrizzlePhoneNumberRepository extends PhoneNumberRepository {
  constructor(
    private readonly db: NodePgDatabase,
    private readonly pool: Pool,
  ) {
    super();
  }

  async findActiveByNumber(number: string): Promise<PhoneNumberEntity | null> {
    const [row] = await this.db
      .select()
      .from(phoneNumbers)
      .where(
        and(eq(phoneNumbers.number, number), isNull(phoneNumbers.releasedAt)),
      )
      .limit(1);
    return row ? toEntity(row) : null;
  }

  async findActiveByBusiness(businessId: string): Promise<PhoneNumberEntity[]> {
    const rows = await this.db
      .select()
      .from(phoneNumbers)
      .where(
        and(
          eq(phoneNumbers.businessId, businessId),
          isNull(phoneNumbers.releasedAt),
        ),
      )
      .orderBy(desc(phoneNumbers.rentedAt));
    return rows.map(toEntity);
  }

  async findActiveById(
    id: string,
    businessId: string,
  ): Promise<PhoneNumberEntity | null> {
    if (!UUID.test(id)) return null;

    const [row] = await this.db
      .select()
      .from(phoneNumbers)
      .where(
        and(
          eq(phoneNumbers.id, id),
          eq(phoneNumbers.businessId, businessId),
          isNull(phoneNumbers.releasedAt),
        ),
      )
      .limit(1);
    return row ? toEntity(row) : null;
  }

  async findAgentIds(phoneNumberIds: string[]): Promise<Map<string, string>> {
    if (phoneNumberIds.length === 0) return new Map();

    const rows = await this.db
      .select({ phoneNumberId: agents.phoneNumberId, agentId: agents.id })
      .from(agents)
      .where(
        and(
          inArray(agents.phoneNumberId, phoneNumberIds),
          isNull(agents.deletedAt),
        ),
      );
    return new Map(rows.map((row) => [row.phoneNumberId, row.agentId]));
  }

  // Inserts a new rent or records the release of a stored one; nothing else
  // changes after a rent. A second active row for the same number still
  // fails on the unique index, so a double rent is never saved silently.
  // The first release date wins, since billing charges up to it.
  async save(phoneNumber: PhoneNumberEntity): Promise<void> {
    await this.db
      .insert(phoneNumbers)
      .values(toRow(phoneNumber))
      .onConflictDoUpdate({
        target: phoneNumbers.id,
        set: { releasedAt: phoneNumber.releasedAt },
        setWhere: isNull(phoneNumbers.releasedAt),
      });
  }

  // A session lock on a dedicated connection: it survives the slow Twilio and
  // Vapi calls without holding a transaction open, and Postgres frees it by
  // itself if the process dies and the connection drops.
  async tryLockNumber(number: string): Promise<NumberLock | null> {
    const client = await this.pool.connect();
    try {
      const { rows } = await client.query<{ locked: boolean }>(
        `SELECT pg_try_advisory_lock(${LOCK_KEY}) AS locked`,
        [number],
      );
      if (!rows[0]?.locked) {
        client.release();
        return null;
      }
    } catch (error) {
      client.release(true);
      throw error;
    }

    return {
      release: async () => {
        try {
          await client.query(`SELECT pg_advisory_unlock(${LOCK_KEY})`, [
            number,
          ]);
          client.release();
        } catch {
          // Dropping the connection frees the lock just as well.
          client.release(true);
        }
      },
    };
  }
}
