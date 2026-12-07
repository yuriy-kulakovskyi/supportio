import { AgentService } from '@modules/agent/application/services/agent.service';
import { AssistantService } from '@modules/agent/application/services/assistant.service';
import { SyncAgentUseCase } from '@modules/agent/application/usecases/sync-agent.usecase';
import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';
import {
  AgentNotFoundError,
  AgentNotLiveError,
} from '@modules/agent/domain/errors/agent.errors';
import { FakeAssistantRepository } from '@modules/agent/tests/fakes/fake-assistant.repository';
import { InMemoryAgentRepository } from '@modules/agent/tests/fakes/in-memory-agent.repository';
import { PhoneNumberService } from '@modules/phone_number/application/services/phone-number.service';
import { PhoneNumberEntity } from '@modules/phone_number/domain/entities/phone-number.entity';
import { InMemoryPhoneNumberRepository } from '@modules/phone_number/tests/fakes/in-memory-phone-number.repository';
import { OutboxService } from '@modules/messaging/application/services/outbox.service';
import { InMemoryOutboxRepository } from '@modules/messaging/tests/fakes/in-memory-outbox.repository';
import { TransactionRunner } from '@shared/transactions/transaction-runner';
import { TransactionService } from '@shared/transactions/transaction.service';

const CREATED_AT = new Date('2026-12-07T10:00:00Z');

// Runs the work as it is: transactions themselves are checked against Postgres.
class PassThroughRunner extends TransactionRunner {
  run<T>(work: () => Promise<T>): Promise<T> {
    return work();
  }
}

describe('SyncAgentUseCase', () => {
  let agents: InMemoryAgentRepository;
  let assistants: FakeAssistantRepository;
  let outbox: InMemoryOutboxRepository;
  let useCase: SyncAgentUseCase;
  let agent: AgentEntity;

  const sync = (agentId = 'agent_1', businessId = 'usr_1') =>
    useCase.execute({ businessId, agentId });

  beforeEach(async () => {
    agents = new InMemoryAgentRepository();
    assistants = new FakeAssistantRepository();
    const phoneNumbers = new InMemoryPhoneNumberRepository();
    outbox = new InMemoryOutboxRepository();
    useCase = new SyncAgentUseCase(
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
    agent = AgentEntity.create(
      {
        id: 'agent_1',
        businessId: 'usr_1',
        phoneNumberId: 'pn_1',
        name: 'Front desk',
        systemPrompt: 'You answer calls for Acme.',
      },
      CREATED_AT,
    );
    agent.markFailed();
    await agents.save(agent);
  });

  it('puts a failed agent live', async () => {
    const synced = await sync();

    expect(synced.syncStatus).toBe('synced');
    expect(synced.vapiAssistantId).toBe('asst_1');
    expect(assistants.numbers.get('vapi_pn_1')).toBe('asst_1');
    expect(agents.rows.get('agent_1')?.syncStatus).toBe('synced');
  });

  it('updates the assistant the agent already has, never a second one', async () => {
    agent.linkAssistant('asst_9');

    await sync();

    expect(assistants.updated).toEqual(['asst_9']);
    expect(assistants.created.size).toBe(0);
  });

  it('leaves updatedAt alone: a sync is not a change', async () => {
    const synced = await sync();

    expect(synced.updatedAt).toEqual(CREATED_AT);
  });

  it('stays failed and answers 502 when Vapi fails again', async () => {
    assistants.failCreate = true;

    await expect(sync()).rejects.toThrow(AgentNotLiveError);
    expect(agents.rows.get('agent_1')?.syncStatus).toBe('failed');
  });

  it.each([
    ['another business', 'agent_1', 'usr_2'],
    ['an unknown id', 'agent_9', 'usr_1'],
  ])('answers 404 for %s', async (_case, agentId, businessId) => {
    await expect(sync(agentId, businessId)).rejects.toThrow(AgentNotFoundError);
    expect(assistants.created.size).toBe(0);
  });

  it('sends the engine a snapshot on every successful sync', async () => {
    agent.linkAssistant('asst_9');

    await sync();

    expect(outbox.rows).toHaveLength(1);
    expect(outbox.rows[0].payload).toMatchObject({
      external_id: 'agent_1',
      vapi_assistant_id: 'asst_9',
    });
    expect(outbox.rows[0].secrets).toBeNull();
  });

  it('sends nothing when Vapi fails again', async () => {
    assistants.failCreate = true;

    await expect(sync()).rejects.toThrow(AgentNotLiveError);
    expect(outbox.rows).toHaveLength(0);
  });
});
