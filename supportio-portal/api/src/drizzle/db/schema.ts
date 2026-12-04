import { varchar, pgTable, timestamp } from 'drizzle-orm/pg-core';

export const businessAccounts = pgTable('business_account', {
  id: varchar({ length: 64 }).primaryKey(),
  name: varchar({ length: 255 }),
  email: varchar({ length: 254 }).notNull().unique(),
  createdAt: timestamp().notNull(),
});
