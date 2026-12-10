// The id a business pastes into its site's embed snippet: public, so it must
// be unguessable rather than secret. 16 random bytes are 22 base64url chars.
export const PUBLIC_ID_PREFIX = 'cmp_';
export const PUBLIC_ID_BYTES = 16;
export const PUBLIC_ID_PATTERN = /^cmp_[A-Za-z0-9_-]{22}$/;

// Short enough to fit a call button on a phone screen.
export const LABEL_MAX_LENGTH = 40;
