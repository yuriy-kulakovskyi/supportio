import { businessAccounts } from '@drizzle/db/schema';
import { BusinessEntity } from '@modules/business/domain/entities/business.entity';
import { BusinessName } from '@modules/business/domain/value_objects/business-name';
import { CreditAmount } from '@modules/business/domain/value_objects/credit-amount';
import { Email } from '@modules/business/domain/value_objects/email';

export type BusinessRow = typeof businessAccounts.$inferSelect;

export function toEntity(row: BusinessRow): BusinessEntity {
  return new BusinessEntity(
    row.id,
    row.name === null ? null : new BusinessName(row.name),
    new Email(row.email),
    row.createdAt,
    new CreditAmount(row.balance),
    row.isSuspended,
  );
}

export function toRow(business: BusinessEntity): BusinessRow {
  return {
    id: business.id,
    name: business.name,
    email: business.email,
    balance: business.balance.value,
    isSuspended: business.isSuspended,
    createdAt: business.createdAt,
  };
}
