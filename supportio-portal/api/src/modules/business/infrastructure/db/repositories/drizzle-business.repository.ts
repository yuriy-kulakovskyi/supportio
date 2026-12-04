import { eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { businessAccounts } from '@drizzle/db/schema';
import { BusinessEntity } from '@modules/business/domain/entities/business.entity';
import { BusinessName } from '@modules/business/domain/value_objects/business-name';
import { Email } from '@modules/business/domain/value_objects/email';
import { BusinessRepository } from '@modules/business/infrastructure/repositories/business.repository';

type BusinessRow = typeof businessAccounts.$inferSelect;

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
    // id, email and createdAt are fixed at first login; only the name is editable.
    await this.db
      .update(businessAccounts)
      .set({ name: business.name })
      .where(eq(businessAccounts.id, business.id));
  }
}

function toEntity(row: BusinessRow): BusinessEntity {
  return new BusinessEntity(
    row.id,
    row.name === null ? null : new BusinessName(row.name),
    new Email(row.email),
    row.createdAt,
  );
}

function toRow(business: BusinessEntity): BusinessRow {
  return {
    id: business.id,
    name: business.name,
    email: business.email,
    createdAt: business.createdAt,
  };
}
