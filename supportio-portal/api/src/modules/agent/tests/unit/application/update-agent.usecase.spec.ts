import { AgentService } from '@modules/agent/application/services/agent.service';
import { AssistantService } from '@modules/agent/application/services/assistant.service';
import { UpdateAgentUseCase } from '@modules/agent/application/usecases/update-agent.usecase';
import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';
import {
  AgentNotFoundError,
  AgentNotLiveError,
  InvalidAgentPersonaError,
  PhoneNumberTakenError,
} from '@modules/agent/domain/errors/agent.errors';
import { AgentChanges } from '@modules/agent/domain/interfaces/agent.interface';
import { FakeAssistantRepository } from '@modules/agent/tests/fakes/fake-assistant.repository';
import { InMemoryAgentRepository } from '@modules/agent/tests/fakes/in-memory-agent.repository';
import { PhoneNumberService } from '@modules/phone_number/application/services/phone-number.service';
import { PhoneNumberEntity } from '@modules/phone_number/domain/entities/phone-number.entity';
import {
  PhoneNumberBusyError,
  PhoneNumberNotFoundError,
} from '@modules/phone_number/domain/errors/phone-number.errors';
import { InMemoryPhoneNumberRepository } from '@modules/phone_number/tests/fakes/in-memory-phone-number.repository';
import { OutboxService } from '@modules/messaging/application/services/outbox.service';
import { InMemoryOutboxRepository } from '@modules/messaging/tests/fakes/in-memory-outbox.repository';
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

describe('UpdateAgentUseCase', () => {
  let agents: InMemoryAgentRepository;
  let phoneNumbers: InMemoryPhoneNumberRepository;
  let assistants: FakeAssistantRepository;
  let outbox: InMemoryOutboxRepository;
  let useCase: UpdateAgentUseCase;

  const rent = (id: string, number: string, businessId = 'usr_1') =>
    phoneNumbers.save(
      PhoneNumberEntity.create(
        {
          id,
          businessId,
          number,
          twilioSid: `PN_${id}`,
          vapiPhoneNumberId: `vapi_${id}`,
        },
        CREATED_AT,
      ),
    );

  const store = (id: string, phoneNumberId: string) =>
    agents.save(
      AgentEntity.create(
        {
          id,
          businessId: 'usr_1',
          phoneNumberId,
          name: 'Front desk',
          systemPrompt: 'You answer calls for Acme.',
        },
        CREATED_AT,
      ),
    );

  const update = (
    changes: AgentChanges,
    agentId = 'agent_1',
    businessId = 'usr_1',
  ) => useCase.execute({ businessId, agentId, changes });

  beforeEach(async () => {
    jest.useFakeTimers().setSystemTime(NOW);
    agents = new InMemoryAgentRepository();
    phoneNumbers = new InMemoryPhoneNumberRepository();
    assistants = new FakeAssistantRepository();
    outbox = new InMemoryOutboxRepository();
    useCase = new UpdateAgentUseCase(
      new AgentService(agents),
      new AssistantService(assistants),
      new PhoneNumberService(phoneNumbers),
      new OutboxService(outbox),
      new TransactionService(new PassThroughRunner()),
    );
    await rent('pn_1', '+14155550001');
    await store('agent_1', 'pn_1');
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('saves the changes, sets updatedAt and keeps createdAt', async () => {
    const agent = await update({ name: 'Reception', description: 'Bookings' });

    expect(agents.rows.get('agent_1')).toBe(agent);
    expect(agent.persona.name).toBe('Reception');
    expect(agent.persona.description).toBe('Bookings');
    expect(agent.syncStatus).toBe('synced');
    expect(agent.createdAt).toEqual(CREATED_AT);
    expect(agent.updatedAt).toEqual(NOW);
  });

  it('moves the agent to another of the business’s numbers', async () => {
    await rent('pn_2', '+14155550002');

    const agent = await update({ phoneNumberId: 'pn_2' });

    expect(agent.phoneNumberId).toBe('pn_2');
  });

  it('accepts the agent’s own number as a change', async () => {
    const agent = await update({ phoneNumberId: 'pn_1', name: 'Reception' });

    expect(agent.phoneNumberId).toBe('pn_1');
    expect(agent.persona.name).toBe('Reception');
  });

  it('refuses a move onto a number that has another agent', async () => {
    await rent('pn_2', '+14155550002');
    await store('agent_2', 'pn_2');

    await expect(update({ phoneNumberId: 'pn_2' })).rejects.toThrow(
      PhoneNumberTakenError,
    );
    expect(agents.rows.get('agent_2')?.phoneNumberId).toBe('pn_2');
    expect(phoneNumbers.locked.size).toBe(0);
  });

  it('refuses a move while the target number is being changed', async () => {
    await rent('pn_2', '+14155550002');
    phoneNumbers.locked.add('+14155550002');

    await expect(update({ phoneNumberId: 'pn_2' })).rejects.toThrow(
      PhoneNumberBusyError,
    );
    expect(agents.rows.get('agent_1')?.phoneNumberId).toBe('pn_1');
  });

  it('releases the target’s lock after a move', async () => {
    await rent('pn_2', '+14155550002');

    await update({ phoneNumberId: 'pn_2' });

    expect(phoneNumbers.locked.size).toBe(0);
  });

  it('needs no lock when the number stays the same', async () => {
    phoneNumbers.locked.add('+14155550001');

    const agent = await update({ name: 'Reception' });

    expect(agent.persona.name).toBe('Reception');
  });

  it.each([
    ['another business’s number', 'usr_2'],
    ['a released number', 'usr_1'],
  ])('answers 404 for a move onto %s', async (_case, owner) => {
    await rent('pn_2', '+14155550002', owner);
    if (owner === 'usr_1') {
      const number = await phoneNumbers.findActiveById('pn_2', 'usr_1');
      number!.release(NOW);
      await phoneNumbers.save(number!);
    }

    await expect(update({ phoneNumberId: 'pn_2' })).rejects.toThrow(
      PhoneNumberNotFoundError,
    );
    expect(agents.rows.get('agent_1')?.phoneNumberId).toBe('pn_1');
  });

  it.each([
    ['another business', 'agent_1', 'usr_2'],
    ['an unknown id', 'agent_9', 'usr_1'],
  ])('answers 404 for %s', async (_case, agentId, businessId) => {
    await expect(update({ name: 'X1' }, agentId, businessId)).rejects.toThrow(
      AgentNotFoundError,
    );
  });

  it('keeps the agent when a change breaks a rule', async () => {
    await expect(update({ systemPrompt: ' ' })).rejects.toThrow(
      InvalidAgentPersonaError,
    );
    expect(agents.rows.get('agent_1')?.persona.systemPrompt).toBe(
      'You answer calls for Acme.',
    );
  });

  describe('Vapi sync', () => {
    // The agent as it is after a successful create: live on pn_1.
    const live = async () => {
      const agent = agents.rows.get('agent_1')!;
      agent.linkAssistant('asst_1');
      agent.markSynced();
      await agents.save(agent);
      assistants.numbers.set('vapi_pn_1', 'asst_1');
    };

    it('updates the existing assistant instead of creating one', async () => {
      await live();

      const agent = await update({ name: 'Reception' });

      expect(assistants.updated).toEqual(['asst_1']);
      expect(assistants.created.size).toBe(0);
      expect(agent.syncStatus).toBe('synced');
    });

    it('creates the assistant when the agent never got one', async () => {
      const agent = await update({ name: 'Reception' });

      expect(agent.vapiAssistantId).toBe('asst_1');
      expect(assistants.numbers.get('vapi_pn_1')).toBe('asst_1');
      expect(agent.syncStatus).toBe('synced');
    });

    it('moves the assistant to the new number and frees the old one', async () => {
      await live();
      await rent('pn_2', '+14155550002');

      await update({ phoneNumberId: 'pn_2' });

      expect(assistants.numbers.get('vapi_pn_1')).toBeNull();
      expect(assistants.numbers.get('vapi_pn_2')).toBe('asst_1');
    });

    it('keeps the change as failed when Vapi fails, and answers 502', async () => {
      await live();
      assistants.failUpdate = true;

      await expect(update({ name: 'Reception' })).rejects.toThrow(
        AgentNotLiveError,
      );

      const stored = agents.rows.get('agent_1')!;
      expect(stored.persona.name).toBe('Reception');
      expect(stored.syncStatus).toBe('failed');
      expect(stored.vapiAssistantId).toBe('asst_1');
    });

    it('releases the target’s lock when the sync of a move fails', async () => {
      await live();
      await rent('pn_2', '+14155550002');
      assistants.failAttach = true;

      await expect(update({ phoneNumberId: 'pn_2' })).rejects.toThrow(
        AgentNotLiveError,
      );
      expect(phoneNumbers.locked.size).toBe(0);
    });
  });

  describe('engine snapshot', () => {
    const live = async () => {
      const agent = agents.rows.get('agent_1')!;
      agent.linkAssistant('asst_1');
      agent.markSynced();
      await agents.save(agent);
    };

    it('sends the change without a secret when the assistant already existed', async () => {
      await live();

      await update({ name: 'Reception' });

      const [message] = outbox.rows;
      expect(outbox.rows).toHaveLength(1);
      expect(message.payload).toMatchObject({
        name: 'Reception',
        updated_at: NOW.toISOString(),
      });
      expect(message.secrets).toBeNull();
    });

    it('sends the secret when the update created the assistant', async () => {
      await update({ name: 'Reception' });

      expect(outbox.rows[0].secrets).toEqual({
        webhook_secret: assistants.created.get('asst_1'),
      });
    });

    it('lists only the new number after a move', async () => {
      await live();
      await rent('pn_2', '+14155550002');

      await update({ phoneNumberId: 'pn_2' });

      expect(outbox.rows[0].payload.phone_numbers).toEqual([
        {
          number: '+14155550002',
          provider: 'twilio',
          provider_sid: 'PN_pn_2',
          label: null,
        },
      ]);
    });

    it('sends nothing when Vapi fails', async () => {
      await live();
      assistants.failUpdate = true;

      await expect(update({ name: 'Reception' })).rejects.toThrow(
        AgentNotLiveError,
      );
      expect(outbox.rows).toHaveLength(0);
    });
  });
});
