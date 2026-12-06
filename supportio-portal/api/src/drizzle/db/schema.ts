import { sql } from 'drizzle-orm';
import {
  index,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export const businessAccounts = pgTable('business_account', {
  id: varchar({ length: 64 }).primaryKey(),
  name: varchar({ length: 255 }),
  email: varchar({ length: 254 }).notNull().unique(),
  createdAt: timestamp({ withTimezone: true }).notNull(),
});

export const phoneNumbers = pgTable(
  'phone_number',
  {
    id: uuid().primaryKey(),
    businessId: varchar({ length: 64 })
      .notNull()
      .references(() => businessAccounts.id),
    number: varchar({ length: 16 }).notNull(),
    twilioSid: varchar({ length: 64 }).notNull().unique(),
    vapiPhoneNumberId: varchar({ length: 64 }).notNull(),
    rentedAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull(),
    releasedAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    // Released rows stay for billing, so a number is unique only while rented
    // and can be rented again after a release.
    uniqueIndex('phone_number_active_number_idx')
      .on(table.number)
      .where(sql`${table.releasedAt} IS NULL`),
    index('phone_number_business_idx').on(table.businessId),
  ],
);
