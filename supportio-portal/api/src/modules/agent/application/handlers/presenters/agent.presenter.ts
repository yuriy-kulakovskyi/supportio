import { SyncStatus } from '@modules/agent/domain/constants/agent.constants';
import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';

// The Vapi assistant id stays internal: the business never needs it.
export interface AgentDto {
  id: string;
  phoneNumberId: string;
  name: string;
  description: string | null;
  systemPrompt: string;
  greeting: string | null;
  voice: string;
  language: string;
  maxCallDuration: number;
  isActive: boolean;
  syncStatus: SyncStatus;
  createdAt: string;
  updatedAt: string;
}

export function toAgentDto(agent: AgentEntity): AgentDto {
  return {
    id: agent.id,
    phoneNumberId: agent.phoneNumberId,
    name: agent.persona.name,
    description: agent.persona.description,
    systemPrompt: agent.persona.systemPrompt,
    greeting: agent.persona.greeting,
    voice: agent.callSettings.voice,
    language: agent.callSettings.language,
    maxCallDuration: agent.callSettings.maxCallDuration,
    isActive: agent.isActive,
    syncStatus: agent.syncStatus,
    createdAt: agent.createdAt.toISOString(),
    updatedAt: agent.updatedAt.toISOString(),
  };
}
