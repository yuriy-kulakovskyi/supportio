// The Phase 3 envelope's version; the engine rejects any other.
export const ENVELOPE_VERSION = 1;

export const OUTBOX_STATUSES = ['pending', 'sent', 'failed'] as const;
export type OutboxStatus = (typeof OUTBOX_STATUSES)[number];

// How many messages one relay run takes, and how long it holds them: a relay
// that dies mid-batch frees its messages once the lease runs out.
export const RELAY_BATCH_SIZE = 20;
export const RELAY_LEASE_MS = 60_000;

// How long the relay waits between runs when the outbox has no backlog; with
// one, it runs again at once.
export const RELAY_POLL_MS = 2_000;

// A failed send waits 5 s, then twice as long each time, up to 15 minutes.
// After the last attempt the message is failed and needs a person.
export const RETRY_BASE_DELAY_MS = 5_000;
export const RETRY_MAX_DELAY_MS = 15 * 60_000;
export const MAX_SEND_ATTEMPTS = 10;

// Enough to see what went wrong; error messages never carry the payload.
export const LAST_ERROR_MAX_LENGTH = 500;
