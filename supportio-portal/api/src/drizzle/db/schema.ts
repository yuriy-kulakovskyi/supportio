import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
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
  balance: integer().notNull().default(0),
  isSuspended: boolean().notNull().default(false),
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

export const apiKeys = pgTable(
  'api_key',
  {
    id: uuid().primaryKey(),
    businessId: varchar({ length: 64 })
      .notNull()
      .references(() => businessAccounts.id),
    secretHash: varchar({ length: 64 }).notNull().unique(),
    scopes: jsonb().$type<string[]>().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull(),
    lastUsedAt: timestamp({ withTimezone: true }),
    revokedAt: timestamp({ withTimezone: true }),
  },
  (table) => [index('api_key_business_idx').on(table.businessId)],
);

// The keys a business's website embeds use. Public by design (they ship in
// website code), so the key is stored as is; each works only from the
// business's allowed origins.
export const publishableKeys = pgTable(
  'publishable_key',
  {
    id: uuid().primaryKey(),
    businessId: varchar({ length: 64 })
      .notNull()
      .references(() => businessAccounts.id),
    key: varchar({ length: 64 }).notNull().unique(),
    allowedOrigins: jsonb().$type<string[]>().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull(),
    lastUsedAt: timestamp({ withTimezone: true }),
    revokedAt: timestamp({ withTimezone: true }),
  },
  (table) => [index('publishable_key_business_idx').on(table.businessId)],
);

// What a business embeds on its site. It points at the number instead of
// copying it, so the widget never shows a released number.
export const sharedComponents = pgTable(
  'shared_component',
  {
    id: uuid().primaryKey(),
    businessId: varchar({ length: 64 })
      .notNull()
      .references(() => businessAccounts.id),
    // The id in the embed snippet; the widget resolves the number by it.
    publicId: varchar({ length: 32 }).notNull().unique(),
    phoneNumberId: uuid()
      .notNull()
      .references(() => phoneNumbers.id),
    label: varchar({ length: 40 }),
    createdAt: timestamp({ withTimezone: true }).notNull(),
    updatedAt: timestamp({ withTimezone: true }).notNull(),
    // Revoked components stay, so their public id is never reused.
    revokedAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    // Every business read is its live components.
    index('shared_component_business_idx')
      .on(table.businessId)
      .where(sql`${table.revokedAt} IS NULL`),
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

// What the business's agents answer from; sent to the call engine as part of
// the business's knowledge snapshot.
export const knowledgeDocuments = pgTable(
  'knowledge_document',
  {
    id: uuid().primaryKey(),
    businessId: varchar({ length: 64 })
      .notNull()
      .references(() => businessAccounts.id),
    title: varchar({ length: 255 }).notNull(),
    content: text().notNull(),
    source: varchar({ length: 255 }),
    createdAt: timestamp({ withTimezone: true }).notNull(),
    updatedAt: timestamp({ withTimezone: true }).notNull(),
    // Deleted documents stay, so they can be restored or audited later.
    deletedAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    // Every read is the business's live documents, so only they are indexed.
    index('knowledge_document_business_idx')
      .on(table.businessId)
      .where(sql`${table.deletedAt} IS NULL`),
  ],
);

// One row per business: when its knowledge last changed, and how the last
// snapshot to the call engine went.
export const knowledgeSnapshots = pgTable('knowledge_snapshot', {
  businessId: varchar({ length: 64 })
    .primaryKey()
    .references(() => businessAccounts.id),
  // The latest edit's time; a snapshot message older than it is skipped.
  requestedAt: timestamp({ withTimezone: true }).notNull(),
  lastSnapshotAt: timestamp({ withTimezone: true }),
  lastError: text(),
  createdAt: timestamp({ withTimezone: true }).notNull(),
});

// Messages to the call engine, written in the same transaction as the change
// that caused them and sent later by the relay, so a message leaves only for
// a committed change and is never lost while SQS is down.
export const outboxMessages = pgTable(
  'outbox_message',
  {
    // Sent as the envelope's event_id, so the engine can drop duplicates.
    id: uuid().primaryKey(),
    type: varchar({ length: 64 }).notNull(),
    version: integer().notNull(),
    payload: jsonb().$type<Record<string, unknown>>().notNull(),
    // Kept apart from the payload and cleared once the row is sent or failed,
    // so a secret never stays in the table.
    secrets: jsonb().$type<Record<string, string>>(),
    occurredAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull(),
    status: varchar({ length: 16 }).notNull(),
    attempts: integer().notNull(),
    availableAt: timestamp({ withTimezone: true }).notNull(),
    lockedUntil: timestamp({ withTimezone: true }),
    lastError: text(),
    sentAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    // The relay only ever looks for pending rows that are due.
    index('outbox_message_pending_idx')
      .on(table.availableAt)
      .where(sql`${table.status} = 'pending'`),
  ],
);

export const callerProfiles = pgTable(
  'caller_profile',
  {
    id: uuid().primaryKey(),
    businessId: varchar({ length: 64 })
      .notNull()
      .references(() => businessAccounts.id),
    phoneNumber: varchar({ length: 16 }).notNull(),
    name: varchar({ length: 255 }),
    callsCount: integer().notNull(),
    // A profile only exists because of a call, so there always is one.
    lastCallAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull(),
    updatedAt: timestamp({ withTimezone: true }).notNull(),
    deletedAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    // Partial, so a deleted profile doesn't block a new one for the same
    // number; it also serves the per-business lookups.
    uniqueIndex('caller_profile_business_phone_number_idx')
      .on(table.businessId, table.phoneNumber)
      .where(sql`${table.deletedAt} IS NULL`),
  ],
);

// A problem an agent resolved on a call, and how: learned by the call engine
// and shown so the business can review it. The engine is the source of truth;
// the business can only delete a case, never edit one.
export const bottlenecks = pgTable(
  'bottleneck',
  {
    // The engine's id, so a re-delivered call maps to the same case and a
    // deletion can name it back to the engine.
    id: uuid().primaryKey(),
    businessId: varchar({ length: 64 })
      .notNull()
      .references(() => businessAccounts.id),
    // The agent that learned it on the call. Deleted agents are kept, so the
    // case still shows who learned it.
    agentId: uuid()
      .notNull()
      .references(() => agents.id),
    // The call it was learned on (the engine's call id).
    callId: uuid()
      .notNull()
      .references(() => calls.id),
    problem: text().notNull(),
    resolution: text().notNull(),
    // When the call it was learned on ended.
    learnedAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull(),
    // Kept after a deletion, so a re-delivered call never brings it back.
    deletedAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    // The business's list: visible cases, newest first.
    index('bottleneck_business_learned_idx')
      .on(table.businessId, table.learnedAt.desc(), table.id.desc())
      .where(sql`${table.deletedAt} IS NULL`),
  ],
);

export const processedMessages = pgTable('processed_message', {
  eventId: uuid().primaryKey(),
  type: varchar({ length: 64 }).notNull(),
  processedAt: timestamp({ withTimezone: true }).notNull(),
});

export const calls = pgTable(
  'call',
  {
    id: uuid().primaryKey(),
    businessId: varchar({ length: 64 })
      .notNull()
      .references(() => businessAccounts.id),
    agentId: uuid()
      .notNull()
      .references(() => agents.id),
    vapiCallId: varchar({ length: 64 }).notNull().unique(),
    callerNumber: varchar({ length: 16 }).notNull(),
    callerName: varchar({ length: 100 }),
    // ended_at, else started_at, else occurred_at: always set, so calls can be
    // listed in order even when Vapi reported no times.
    calledAt: timestamp({ withTimezone: true }).notNull(),
    startedAt: timestamp({ withTimezone: true }),
    endedAt: timestamp({ withTimezone: true }),
    summary: text(),
    transcript: text(),
    transcriptTruncated: boolean().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    // The business's call history, newest first.
    index('call_business_called_idx').on(
      table.businessId,
      table.calledAt.desc(),
      table.id.desc(),
    ),
  ],
);
