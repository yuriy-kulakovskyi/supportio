import { AgentService } from '@modules/agent/application/services/agent.service';
import { AssistantService } from '@modules/agent/application/services/assistant.service';
import { DeleteAgentUseCase } from '@modules/agent/application/usecases/delete-agent.usecase';
import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';
import { AgentNotFoundError } from '@modules/agent/domain/errors/agent.errors';
import { FakeAssistantRepository } from '@modules/agent/tests/fakes/fake-assistant.repository';
import { InMemoryAgentRepository } from '@modules/agent/tests/fakes/in-memory-agent.repository';
import { OutboxService } from '@modules/messaging/application/services/outbox.service';
import { InMemoryOutboxRepository } from '@modules/messaging/tests/fakes/in-memory-outbox.repository';
import { PhoneNumberService } from '@modules/phone_number/application/services/phone-number.service';
import { PhoneNumberEntity } from '@modules/phone_number/domain/entities/phone-number.entity';
import { InMemoryPhoneNumberRepository } from '@modules/phone_number/tests/fakes/in-memory-phone-number.repository';
import { UpstreamUnavailableError } from '@shared/errors/upstream.error';
import { TransactionRunner } from '@shared/transactions/transaction-runner';
import { TransactionService } from '@shared/transactions/transaction.service';

const CREATED_AT = new Date('2026-12-07T10:00:00Z');
const NOW = new Date('2026-12-09T10:00:00Z');

class PassThroughRunner extends TransactionRunner {
  run<T>(work: () => Promise<T>): Promise<T> {
    return work();
  }
}

describe('DeleteAgentUseCase', () => {
  let agents: InMemoryAgentRepository;
  let assistants: FakeAssistantRepository;
  let outbox: InMemoryOutboxRepository;
  let useCase: DeleteAgentUseCase;

  const remove = (agentId = 'agent_1', businessId = 'usr_1') =>
    useCase.execute({ businessId, agentId });

  const store = async (id: string, live: boolean) => {
    const agent = AgentEntity.create(
      {
        id,
        businessId: 'usr_1',
        phoneNumberId: 'pn_1',
        name: 'Front desk',
        systemPrompt: 'You answer calls for Acme.',
      },
      CREATED_AT,
    );
    if (live) {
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
    useCase = new DeleteAgentUseCase(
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
    assistants.numbers.set('vapi_pn_1', 'asst_1');
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('detaches the number, deletes the assistant and tells the engine', async () => {
    await store('agent_1', true);

    const deleted = await remove();

    expect(assistants.numbers.get('vapi_pn_1')).toBeNull();
    expect(assistants.deleted).toEqual(['asst_1']);
    expect(deleted.deletedAt).toEqual(NOW);
    expect(outbox.rows.map((m) => [m.type, m.payload])).toEqual([
      [
        'agent.deleted',
        {
          external_id: 'agent_1',
          vapi_assistant_id: 'asst_1',
          updated_at: NOW.toISOString(),
        },
      ],
    ]);
    expect(outbox.rows[0].secrets).toBeNull();
  });

  it('frees the number and hides the agent from lookups', async () => {
    await store('agent_1', true);

    await remove();

    await expect(agents.findById('agent_1', 'usr_1')).resolves.toBeNull();
    await expect(agents.findByBusiness('usr_1')).resolves.toEqual([]);
    // A new agent can take the number.
    await store('agent_2', false);
    await expect(agents.findById('agent_2', 'usr_1')).resolves.not.toBeNull();
  });

  it('leaves Vapi alone for an agent that never went live', async () => {
    await store('agent_1', false);

    const deleted = await remove();

    expect(assistants.deleted).toEqual([]);
    expect(assistants.numbers.get('vapi_pn_1')).toBe('asst_1');
    expect(deleted.deletedAt).toEqual(NOW);
    expect(outbox.rows.map((m) => m.type)).toEqual(['agent.deleted']);
  });

  it('changes nothing when Vapi fails, so the delete can be retried', async () => {
    await store('agent_1', true);
    assistants.failDelete = true;

    await expect(remove()).rejects.toThrow(UpstreamUnavailableError);

    const kept = await agents.findById('agent_1', 'usr_1');
    expect(kept?.deletedAt).toBeNull();
    expect(outbox.rows).toHaveLength(0);

    assistants.failDelete = false;
    await remove();
    expect(assistants.deleted).toEqual(['asst_1']);
  });

  it.each([
    ['another business', 'agent_1', 'usr_2'],
    ['an unknown id', 'agent_9', 'usr_1'],
  ])('answers 404 for %s', async (_case, agentId, businessId) => {
    await store('agent_1', true);

    await expect(remove(agentId, businessId)).rejects.toThrow(
      AgentNotFoundError,
    );
    expect(assistants.deleted).toEqual([]);
  });

  it('answers 404 for an agent already deleted', async () => {
    await store('agent_1', true);
    await remove();

    await expect(remove()).rejects.toThrow(AgentNotFoundError);
  });
});
