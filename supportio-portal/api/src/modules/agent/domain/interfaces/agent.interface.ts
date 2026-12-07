import { AgentPersonaData } from '@modules/agent/domain/value_objects/agent-persona';

export interface NewAgent extends AgentPersonaData {
  id: string;
  businessId: string;
  phoneNumberId: string;
  voice?: string;
  language?: string;
  maxCallDuration?: number;
}
