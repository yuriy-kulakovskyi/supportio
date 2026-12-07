import { AgentPersonaData } from '@modules/agent/domain/value_objects/agent-persona';

export interface NewAgent extends AgentPersonaData {
  id: string;
  businessId: string;
  phoneNumberId: string;
  voice?: string;
  language?: string;
  maxCallDuration?: number;
}

// Only what the business wants changed. Absent keeps the current value;
// null clears an optional text.
export interface AgentChanges {
  phoneNumberId?: string;
  name?: string;
  systemPrompt?: string;
  description?: string | null;
  greeting?: string | null;
  voice?: string;
  language?: string;
  maxCallDuration?: number;
}
