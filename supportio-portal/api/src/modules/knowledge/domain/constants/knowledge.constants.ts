export const TITLE_MAX_LENGTH = 200;
export const SOURCE_MAX_LENGTH = 255;

// Sizes are UTF-8 bytes, as the call engine counts them: Cyrillic text takes
// two bytes a letter, so it reaches the limit at about half the characters.
export const DOCUMENT_MAX_BYTES = 2 * 1024 * 1024;

// The engine refuses a snapshot over 20 MB of text, so the portal refuses the
// edit that would make one: every document plus every resolved case.
export const BUSINESS_KNOWLEDGE_MAX_BYTES = 20 * 1024 * 1024;

// How long a snapshot waits after an edit, so a burst of edits sends one.
export const SNAPSHOT_DELAY_MS = 5_000;
