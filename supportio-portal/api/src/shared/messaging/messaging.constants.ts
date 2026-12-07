// The Phase 3 envelope's version; the engine rejects any other.
export const ENVELOPE_VERSION = 1;

export const OUTBOX_STATUSES = ['pending', 'sent', 'failed'] as const;
export type OutboxStatus = (typeof OUTBOX_STATUSES)[number];
