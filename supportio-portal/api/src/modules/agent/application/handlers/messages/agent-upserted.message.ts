import {
  LLM_MODEL,
  LLM_TEMPERATURE,
} from '@modules/agent/domain/constants/agent.constants';
import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';
import { PhoneNumberEntity } from '@modules/phone_number/domain/entities/phone-number.entity';

export const AGENT_UPSERTED = 'agent.upserted';

// The agent as the call engine stores it (Phase 3, U-3). The webhook secret
// is not here: it travels in the outbox's secrets, only on create and
// rotation.
export function toAgentUpsertedPayload(
  agent: AgentEntity,
  phoneNumber: PhoneNumberEntity,
): Record<string, unknown> {
  return {
    external_id: agent.id,
    vapi_assistant_id: agent.vapiAssistantId,
    business_id: agent.businessId,
    name: agent.persona.name,
    description: agent.persona.description,
    system_prompt: agent.persona.systemPrompt,
    greeting: agent.persona.greeting,
    voice: agent.callSettings.voice,
    language: agent.callSettings.language,
    llm_model: LLM_MODEL,
    temperature: LLM_TEMPERATURE,
    max_call_duration: agent.callSettings.maxCallDuration,
    is_active: agent.isActive,
    // The engine routes calls by the dialled number. Bought on Twilio,
    // imported into Vapi; the portal has no labels for numbers.
    phone_numbers: [
      {
        number: phoneNumber.number,
        provider: 'twilio',
        provider_sid: phoneNumber.twilioSid,
        label: null,
      },
    ],
    // The engine drops a snapshot no newer than the last one it applied.
    updated_at: agent.updatedAt.toISOString(),
  };
}
