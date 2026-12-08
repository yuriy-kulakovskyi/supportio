export const TITLE_MAX_LENGTH = 200;
export const SOURCE_MAX_LENGTH = 255;

// Sizes are UTF-8 bytes, as the call engine counts them: Cyrillic text takes
// two bytes a letter, so it reaches the limit at about half the characters.
export const DOCUMENT_MAX_BYTES = 2 * 1024 * 1024;

// The engine refuses a snapshot over 20 MB of text, so the portal refuses the
// edit that would make one: every live document's content.
export const BUSINESS_KNOWLEDGE_MAX_BYTES = 20 * 1024 * 1024;

// How long a snapshot waits after an edit, so a burst of edits sends one.
export const SNAPSHOT_DELAY_MS = 5_000;

// Uploads in flight at once for one snapshot: enough to finish a large
// knowledge base well inside the relay's 60-second hold on the message.
export const SNAPSHOT_UPLOAD_CONCURRENCY = 8;

// What the business sees in its knowledge status when a snapshot fails.
// Never the underlying error: that can name buckets, keys or AWS accounts.
export const SNAPSHOT_TOO_LARGE_ERROR =
  'Your knowledge is over 20 MB, so the agents still use the previous version. Remove or shorten a document.';
export const SNAPSHOT_SEND_ERROR =
  'Sending your knowledge to the agents failed. It is retried automatically.';

// Whether a document has reached the agents: synced once a snapshot went
// out after its last change, failed while the latest attempt failed,
// pending until then.
export const DOCUMENT_SYNC_STATUSES = ['synced', 'pending', 'failed'] as const;
export type DocumentSyncStatus = (typeof DOCUMENT_SYNC_STATUSES)[number];
