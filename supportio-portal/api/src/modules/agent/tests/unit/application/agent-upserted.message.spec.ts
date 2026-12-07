import { toAgentUpsertedPayload } from '@modules/agent/application/handlers/messages/agent-upserted.message';
import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';
import { PhoneNumberEntity } from '@modules/phone_number/domain/entities/phone-number.entity';

const CREATED_AT = new Date('2026-12-07T10:00:00Z');
const UPDATED_AT = new Date('2026-12-08T09:30:00Z');

describe('toAgentUpsertedPayload', () => {
  const phoneNumber = PhoneNumberEntity.create(
    {
      id: 'pn_1',
      businessId: 'usr_1',
      number: '+14155550001',
      twilioSid: 'PN123',
      vapiPhoneNumberId: 'vapi_pn_1',
    },
    CREATED_AT,
  );

  const agent = () => {
    const live = AgentEntity.create(
      {
        id: 'agent_1',
        businessId: 'usr_1',
        phoneNumberId: 'pn_1',
        name: 'Front desk',
        systemPrompt: 'You answer calls for Acme.',
        description: 'Bookings for Acme dental clinic',
        greeting: 'Hi, Acme here.',
        voice: 'vapi:Lily',
        language: 'uk',
        maxCallDuration: 300,
      },
      CREATED_AT,
    );
    live.update({}, UPDATED_AT);
    live.linkAssistant('asst_1');
    live.markSynced();
    return live;
  };

  it('has exactly the fields of the Phase 3 contract', () => {
    expect(toAgentUpsertedPayload(agent(), phoneNumber)).toEqual({
      external_id: 'agent_1',
      vapi_assistant_id: 'asst_1',
      business_id: 'usr_1',
      name: 'Front desk',
      description: 'Bookings for Acme dental clinic',
      system_prompt: 'You answer calls for Acme.',
      greeting: 'Hi, Acme here.',
      voice: 'vapi:Lily',
      language: 'uk',
      llm_model: 'openai/gpt-oss-120b',
      temperature: 0.7,
      max_call_duration: 300,
      is_active: true,
      phone_numbers: [
        {
          number: '+14155550001',
          provider: 'twilio',
          provider_sid: 'PN123',
          label: null,
        },
      ],
      updated_at: '2026-12-08T09:30:00.000Z',
    });
  });

  it('never carries the webhook secret', () => {
    expect(toAgentUpsertedPayload(agent(), phoneNumber)).not.toHaveProperty(
      'webhook_secret',
    );
  });
});
