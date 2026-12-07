import { AgentService } from '@modules/agent/application/services/agent.service';
import { AssistantService } from '@modules/agent/application/services/assistant.service';
import { RotateAgentSecretUseCase } from '@modules/agent/application/usecases/rotate-agent-secret.usecase';
import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';
import {
  AgentNotFoundError,
  AgentNotSyncedError,
} from '@modules/agent/domain/errors/agent.errors';
import { FakeAssistantRepository } from '@modules/agent/tests/fakes/fake-assistant.repository';
import { InMemoryAgentRepository } from '@modules/agent/tests/fakes/in-memory-agent.repository';
import { OutboxService } from '@modules/messaging/application/services/outbox.service';
import { InMemoryOutboxRepository } from '@modules/messaging/tests/fakes/in-memory-outbox.repository';
import { PhoneNumberService } from '@modules/phone_number/application/services/phone-number.service';
import { PhoneNumberEntity } from '@modules/phone_number/domain/entities/phone-number.entity';
import { InMemoryPhoneNumberRepository } from '@modules/phone_number/tests/fakes/in-memory-phone-number.repository';
import { TransactionRunner } from '@shared/transactions/transaction-runner';
import { TransactionService } from '@shared/transactions/transaction.service';

const CREATED_AT = new Date('2026-12-07T10:00:00Z');
const NOW = new Date('2026-12-08T10:00:00Z');

// Runs the work as it is: transactions themselves are checked against Postgres.
class PassThroughRunner extends TransactionRunner {
  run<T>(work: () => Promise<T>): Promise<T> {
    return work();
  }
}

describe('RotateAgentSecretUseCase', () => {
  let agents: InMemoryAgentRepository;
  let assistants: FakeAssistantRepository;
  let outbox: InMemoryOutboxRepository;
  let useCase: RotateAgentSecretUseCase;

  const rotate = (agentId = 'agent_1', businessId = 'usr_1') =>
    useCase.execute({ businessId, agentId });

  const store = async (id: string, phoneNumberId: string, synced: boolean) => {
    const agent = AgentEntity.create(
      {
        id,
        businessId: 'usr_1',
        phoneNumberId,
        name: 'Front desk',
        systemPrompt: 'You answer calls for Acme.',
      },
      CREATED_AT,
    );
    if (synced) {
      agent.linkAssistant('asst_1');
      agent.markSynced();
    }
    await agents.save(agent);
  };

  beforeEach(async () => {
    jest.useFakeTimers().setSystemTime(NOW);
    agents = new InMemoryAgentRepository();
    assistants = new FakeAssistantRepository();
    outbox = new InMemoryOutboxRepository();
    const phoneNumbers = new InMemoryPhoneNumberRepository();
    useCase = new RotateAgentSecretUseCase(
      new AgentService(agents),
      new AssistantService(assistants),
      new PhoneNumberService(phoneNumbers),
      new OutboxService(outbox),
      new TransactionService(new PassThroughRunner()),
    );
    await phoneNumbers.save(
      PhoneNumberEntity.create(
        {
          id: 'pn_1',
          businessId: 'usr_1',
          number: '+14155550001',
          twilioSid: 'PN_1',
          vapiPhoneNumberId: 'vapi_pn_1',
        },
        CREATED_AT,
      ),
    );
    await store('agent_1', 'pn_1', true);
    assistants.created.set('asst_1', 'old-secret');
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('leaves Vapi on the old secret for now', async () => {
    await rotate();

    expect(assistants.created.get('asst_1')).toBe('old-secret');
  });

  it('sends the engine the new secret first, in a snapshot with a new updated_at', async () => {
    const rotated = await rotate();

    const [upserted] = outbox.rows;
    expect(upserted.type).toBe('agent.upserted');
    expect(upserted.payload).toMatchObject({
      external_id: 'agent_1',
      updated_at: NOW.toISOString(),
    });
    expect(upserted.payload).not.toHaveProperty('webhook_secret');
    const secret = upserted.secrets!.webhook_secret;
    expect(Buffer.from(secret, 'base64url')).toHaveLength(32);
    expect(rotated.updatedAt).toEqual(NOW);
    expect(rotated.createdAt).toEqual(CREATED_AT);
  });

  it('queues the Vapi switch a minute later, with the same secret', async () => {
    await rotate();

    const [upserted, switchSecret] = outbox.rows;
    expect(switchSecret.type).toBe('agent.secret-switch');
    expect(switchSecret.payload).toEqual({
      agent_id: 'agent_1',
      business_id: 'usr_1',
      upserted_event_id: upserted.id,
    });
    expect(switchSecret.secrets).toEqual(upserted.secrets);
    expect(switchSecret.availableAt).toEqual(new Date(NOW.getTime() + 60_000));
  });

  it('never puts the secret on the agent', async () => {
    const rotated = await rotate();

    expect(JSON.stringify(rotated)).not.toContain(
      outbox.rows[0].secrets!.webhook_secret,
    );
  });

  it('answers 409 for an agent that was never synced, and queues nothing', async () => {
    await store('agent_2', 'pn_2', false);

    await expect(rotate('agent_2')).rejects.toThrow(AgentNotSyncedError);
    expect(outbox.rows).toHaveLength(0);
  });

  it.each([
    ['another business', 'agent_1', 'usr_2'],
    ['an unknown id', 'agent_9', 'usr_1'],
  ])('answers 404 for %s', async (_case, agentId, businessId) => {
    await expect(rotate(agentId, businessId)).rejects.toThrow(
      AgentNotFoundError,
    );
    expect(outbox.rows).toHaveLength(0);
  });
});
