import { eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { businessAccounts } from '@drizzle/db/schema';
import { BusinessEntity } from '@modules/business/domain/entities/business.entity';
import {
  toEntity,
  toRow,
} from '@modules/business/infrastructure/db/mappers/business.mapper';
import { BusinessRepository } from '@modules/business/infrastructure/repositories/business.repository';

export class DrizzleBusinessRepository extends BusinessRepository {
  constructor(private readonly db: NodePgDatabase) {
    super();
  }

  async findById(id: string): Promise<BusinessEntity | null> {
    const [row] = await this.db
      .select()
      .from(businessAccounts)
      .where(eq(businessAccounts.id, id))
      .limit(1);
    return row ? toEntity(row) : null;
  }

  async insertIfAbsent(business: BusinessEntity): Promise<BusinessEntity> {
    const [inserted] = await this.db
      .insert(businessAccounts)
      .values(toRow(business))
      .onConflictDoNothing({ target: businessAccounts.id })
      .returning();
    if (inserted) return toEntity(inserted);

    const existing = await this.findById(business.id);
    if (!existing) {
      // Only possible if the conflicting row was deleted between the two queries.
      throw new Error(`Business ${business.id} vanished during insert.`);
    }
    return existing;
  }

  async update(business: BusinessEntity): Promise<void> {
    // id, email and createdAt are fixed at first login.
    await this.db
      .update(businessAccounts)
      .set({
        name: business.name,
        balance: business.balance.value,
        isSuspended: business.isSuspended,
      })
      .where(eq(businessAccounts.id, business.id));
  }
}
