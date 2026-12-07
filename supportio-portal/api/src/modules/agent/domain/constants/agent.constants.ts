// Vapi rejects an assistant name longer than 40 characters.
export const NAME_MIN_LENGTH = 2;
export const NAME_MAX_LENGTH = 40;
export const SYSTEM_PROMPT_MAX_LENGTH = 20_000;
export const DESCRIPTION_MAX_LENGTH = 1_000;
export const GREETING_MAX_LENGTH = 1_000;

export const MIN_CALL_DURATION_SECONDS = 60;
export const MAX_CALL_DURATION_SECONDS = 3_600;
export const DEFAULT_CALL_DURATION_SECONDS = 600;

export const LANGUAGES = ['en', 'uk'] as const;
export const DEFAULT_LANGUAGE = 'en';

// `<provider>:<voiceId>`, the form the call engine stores; Vapi's own voices.
export const VOICES = [
  'vapi:Elliot',
  'vapi:Kylie',
  'vapi:Rohan',
  'vapi:Lily',
  'vapi:Savannah',
  'vapi:Hana',
  'vapi:Neha',
  'vapi:Cole',
  'vapi:Harry',
  'vapi:Paige',
  'vapi:Spencer',
] as const;
export const DEFAULT_VOICE = 'vapi:Elliot';

export const SYNC_STATUSES = ['pending', 'synced', 'failed'] as const;
export type SyncStatus = (typeof SYNC_STATUSES)[number];

// The platform runs one LLM for every agent; businesses don't choose it.
// Vapi runs it on calls, and the call engine gets the same values.
export const LLM_PROVIDER = 'groq';
export const LLM_MODEL = 'openai/gpt-oss-120b';
export const LLM_TEMPERATURE = 0.7;

// How long after a rotation Vapi switches to the new secret: time for the
// relay and EventBridge to bring it to the engine first. The engine keeps
// the old secret valid for an hour, so a late switch is safe.
export const SECRET_SWITCH_DELAY_MS = 60_000;
