// A publishable key ships in website code, so it is public by design: it
// only resolves the business's own components, and only on its origins.
export const PUBLISHABLE_KEY_PREFIX = 'pk_live_';
export const PUBLISHABLE_KEY_BYTES = 24;
// 24 random bytes are 32 base64url characters.
export const PUBLISHABLE_KEY_PATTERN = /^pk_live_[A-Za-z0-9_-]{32}$/;

export const MAX_ALLOWED_ORIGINS = 10;

// Plain http only for local development; every real site uses https.
export const LOCAL_HOSTNAMES: readonly string[] = ['localhost', '127.0.0.1'];

// lastUsedAt is written at most this often, so page views don't each cost a
// database write.
export const LAST_USED_WRITE_INTERVAL_MS = 60_000;
