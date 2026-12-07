import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';

export const AGENT_DELETED = 'agent.deleted';

// Phase 3, U-3. The engine deactivates the agent and releases its numbers,
// keeping its calls, cases and caller profiles.
export function toAgentDeletedPayload(
  agent: AgentEntity,
): Record<string, unknown> {
  return {
    external_id: agent.id,
    vapi_assistant_id: agent.vapiAssistantId,
    // Newer than the last snapshot, so the engine's stale check applies it.
    updated_at: agent.updatedAt.toISOString(),
  };
}
