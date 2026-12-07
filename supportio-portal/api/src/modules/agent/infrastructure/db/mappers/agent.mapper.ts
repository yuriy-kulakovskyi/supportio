import { agents } from '@drizzle/db/schema';
import {
  SYNC_STATUSES,
  SyncStatus,
} from '@modules/agent/domain/constants/agent.constants';
import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';
import { AgentPersona } from '@modules/agent/domain/value_objects/agent-persona';
import { CallSettings } from '@modules/agent/domain/value_objects/call-settings';

export type AgentRow = typeof agents.$inferSelect;

export function toEntity(row: AgentRow): AgentEntity {
  return new AgentEntity(
    row.id,
    row.businessId,
    row.phoneNumberId,
    new AgentPersona({
      name: row.name,
      systemPrompt: row.systemPrompt,
      description: row.description,
      greeting: row.greeting,
    }),
    new CallSettings({
      voice: row.voice,
      language: row.language,
      maxCallDuration: row.maxCallDuration,
    }),
    row.isActive,
    row.vapiAssistantId,
    toSyncStatus(row.syncStatus),
    row.createdAt,
    row.updatedAt,
    row.deletedAt,
  );
}

export function toRow(agent: AgentEntity): AgentRow {
  return {
    id: agent.id,
    businessId: agent.businessId,
    phoneNumberId: agent.phoneNumberId,
    name: agent.persona.name,
    description: agent.persona.description,
    systemPrompt: agent.persona.systemPrompt,
    greeting: agent.persona.greeting,
    voice: agent.callSettings.voice,
    language: agent.callSettings.language,
    maxCallDuration: agent.callSettings.maxCallDuration,
    isActive: agent.isActive,
    vapiAssistantId: agent.vapiAssistantId,
    syncStatus: agent.syncStatus,
    createdAt: agent.createdAt,
    updatedAt: agent.updatedAt,
    deletedAt: agent.deletedAt,
  };
}

// The column is a plain varchar, so a hand-edited row could hold anything;
// fail loudly instead of carrying an unknown status around.
function toSyncStatus(value: string): SyncStatus {
  if (!(SYNC_STATUSES as readonly string[]).includes(value)) {
    throw new Error(`Unknown agent sync status: ${value}`);
  }
  return value as SyncStatus;
}
