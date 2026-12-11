// Mirrors the portal API's agent rules (agent.constants.ts there), so the
// form offers only what the API accepts.
export const AGENT_VOICES = [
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

export const AGENT_LANGUAGES = [
  { value: 'en', label: 'English' },
  { value: 'uk', label: 'Ukrainian' },
] as const;
export const DEFAULT_LANGUAGE = 'en';

export const MIN_CALL_MINUTES = 1;
export const MAX_CALL_MINUTES = 60;
export const DEFAULT_CALL_MINUTES = 10;

export const NAME_MAX_LENGTH = 40;

// The business's total knowledge allowance (BUSINESS_KNOWLEDGE_MAX_BYTES).
export const KNOWLEDGE_MAX_BYTES = 20 * 1024 * 1024;

export const RENT_COUNTRIES = [
  { value: 'US', label: 'United States' },
  { value: 'CA', label: 'Canada' },
] as const;

export function voiceLabel(voice: string): string {
  return voice.replace(/^vapi:/, '');
}
