import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  pgTable,
  text,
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

export const agents = pgTable(
  'agent',
  {
    id: uuid().primaryKey(),
    businessId: varchar({ length: 64 })
      .notNull()
      .references(() => businessAccounts.id),
    phoneNumberId: uuid()
      .notNull()
      .references(() => phoneNumbers.id),
    name: varchar({ length: 255 }).notNull(),
    description: text(),
    systemPrompt: text().notNull(),
    greeting: text(),
    voice: varchar({ length: 128 }).notNull(),
    language: varchar({ length: 16 }).notNull(),
    maxCallDuration: integer().notNull(),
    isActive: boolean().notNull(),
    vapiAssistantId: varchar({ length: 64 }).unique(),
    syncStatus: varchar({ length: 16 }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull(),
    updatedAt: timestamp({ withTimezone: true }).notNull(),
    // Deleted agents stay, so calls and cases can still show them.
    deletedAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    // One agent per number among the live ones, so deleting an agent frees
    // its number for a new one.
    uniqueIndex('agent_phone_number_idx')
      .on(table.phoneNumberId)
      .where(sql`${table.deletedAt} IS NULL`),
    index('agent_business_idx').on(table.businessId),
  ],
);
