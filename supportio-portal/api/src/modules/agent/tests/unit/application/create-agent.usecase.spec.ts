import { AgentService } from '@modules/agent/application/services/agent.service';
import { AssistantService } from '@modules/agent/application/services/assistant.service';
import {
  CreateAgentCommand,
  CreateAgentUseCase,
} from '@modules/agent/application/usecases/create-agent.usecase';
import {
  AgentNotLiveError,
  InvalidAgentPersonaError,
  PhoneNumberTakenError,
} from '@modules/agent/domain/errors/agent.errors';
import { FakeAssistantRepository } from '@modules/agent/tests/fakes/fake-assistant.repository';
import { InMemoryAgentRepository } from '@modules/agent/tests/fakes/in-memory-agent.repository';
import { PhoneNumberService } from '@modules/phone_number/application/services/phone-number.service';
import { PhoneNumberEntity } from '@modules/phone_number/domain/entities/phone-number.entity';
import {
  PhoneNumberBusyError,
  PhoneNumberNotFoundError,
} from '@modules/phone_number/domain/errors/phone-number.errors';
import { InMemoryPhoneNumberRepository } from '@modules/phone_number/tests/fakes/in-memory-phone-number.repository';
import { KnowledgeSnapshotService } from '@modules/knowledge/application/services/knowledge-snapshot.service';
import { InMemoryKnowledgeSnapshotRepository } from '@modules/knowledge/tests/fakes/in-memory-knowledge-snapshot.repository';
import { OutboxService } from '@modules/messaging/application/services/outbox.service';
import { InMemoryOutboxRepository } from '@modules/messaging/tests/fakes/in-memory-outbox.repository';
import { TransactionRunner } from '@shared/transactions/transaction-runner';
import { TransactionService } from '@shared/transactions/transaction.service';

const NOW = new Date('2026-12-07T10:00:00Z');

// Runs the work as it is: transactions themselves are checked against Postgres.
class PassThroughRunner extends TransactionRunner {
  run<T>(work: () => Promise<T>): Promise<T> {
    return work();
  }
}

describe('CreateAgentUseCase', () => {
  let agents: InMemoryAgentRepository;
  let phoneNumbers: InMemoryPhoneNumberRepository;
  let assistants: FakeAssistantRepository;
  let knowledgeSnapshots: InMemoryKnowledgeSnapshotRepository;
  let outbox: InMemoryOutboxRepository;
  let useCase: CreateAgentUseCase;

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
        NOW,
      ),
    );

  const create = (overrides: Partial<CreateAgentCommand> = {}) =>
    useCase.execute({
      businessId: 'usr_1',
      phoneNumberId: 'pn_1',
      name: 'Front desk',
      systemPrompt: 'You answer calls for Acme.',
      ...overrides,
    });

  beforeEach(async () => {
    jest.useFakeTimers().setSystemTime(NOW);
    agents = new InMemoryAgentRepository();
    phoneNumbers = new InMemoryPhoneNumberRepository();
    assistants = new FakeAssistantRepository();
    outbox = new InMemoryOutboxRepository();
    knowledgeSnapshots = new InMemoryKnowledgeSnapshotRepository();
    useCase = new CreateAgentUseCase(
      new AgentService(agents),
      new AssistantService(assistants),
      new PhoneNumberService(phoneNumbers),
      new OutboxService(outbox),
      new KnowledgeSnapshotService(knowledgeSnapshots),
      new TransactionService(new PassThroughRunner()),
    );
    await rent('pn_1', '+14155550001');
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('stores the agent and puts it live on the business’s number', async () => {
    const agent = await create({ description: 'Bookings for Acme' });

    expect(agents.rows.get(agent.id)).toBe(agent);
    expect(agent.businessId).toBe('usr_1');
    expect(agent.phoneNumberId).toBe('pn_1');
    expect(agent.persona.description).toBe('Bookings for Acme');
    expect(agent.syncStatus).toBe('synced');
    expect(agent.vapiAssistantId).toBe('asst_1');
    expect(assistants.numbers.get('vapi_pn_1')).toBe('asst_1');
    expect(agent.createdAt).toEqual(NOW);
    expect(agent.updatedAt).toEqual(NOW);
  });

  it('gives every agent its own id', async () => {
    await rent('pn_2', '+14155550002');

    const first = await create();
    const second = await create({ phoneNumberId: 'pn_2' });

    expect(first.id).not.toBe(second.id);
  });

  it('refuses a second agent on the same number', async () => {
    await create();

    await expect(create({ name: 'Another' })).rejects.toThrow(
      PhoneNumberTakenError,
    );
    expect(agents.rows.size).toBe(1);
    // Released on failure too, so the number never stays locked.
    expect(phoneNumbers.locked.size).toBe(0);
  });

  it('refuses while the number is being changed, and stores nothing', async () => {
    phoneNumbers.locked.add('+14155550001');

    await expect(create()).rejects.toThrow(PhoneNumberBusyError);
    expect(agents.rows.size).toBe(0);
  });

  it('releases the number’s lock after a create', async () => {
    await create();

    expect(phoneNumbers.locked.size).toBe(0);
  });

  it('answers 404 for another business’s number', async () => {
    await rent('pn_2', '+14155550002', 'usr_2');

    await expect(create({ phoneNumberId: 'pn_2' })).rejects.toThrow(
      PhoneNumberNotFoundError,
    );
    expect(agents.rows.size).toBe(0);
  });

  it('answers 404 for a released number', async () => {
    const number = await phoneNumbers.findActiveById('pn_1', 'usr_1');
    number!.release(NOW);
    await phoneNumbers.save(number!);

    await expect(create()).rejects.toThrow(PhoneNumberNotFoundError);
  });

  it('stores nothing when the settings are invalid', async () => {
    await expect(create({ systemPrompt: ' ' })).rejects.toThrow(
      InvalidAgentPersonaError,
    );
    expect(agents.rows.size).toBe(0);
  });

  it('creates the assistant with a fresh secret of 32 random bytes', async () => {
    await create();

    const secret = assistants.created.get('asst_1');
    expect(Buffer.from(secret!, 'base64url')).toHaveLength(32);
  });

  it('never puts the secret on the agent', async () => {
    const agent = await create();

    expect(JSON.stringify(agent)).not.toContain(
      assistants.created.get('asst_1'),
    );
  });

  it('keeps the agent as failed when Vapi fails, and answers 502', async () => {
    assistants.failCreate = true;

    await expect(create()).rejects.toThrow(AgentNotLiveError);

    const [stored] = agents.rows.values();
    expect(stored.syncStatus).toBe('failed');
    expect(stored.vapiAssistantId).toBeNull();
    expect(phoneNumbers.locked.size).toBe(0);
  });

  it('keeps the assistant id when only the attach fails', async () => {
    assistants.failAttach = true;

    await expect(create()).rejects.toThrow(AgentNotLiveError);

    const [stored] = agents.rows.values();
    expect(stored.syncStatus).toBe('failed');
    expect(stored.vapiAssistantId).toBe('asst_1');
  });

  it('calls Vapi only once the agent is stored', async () => {
    await create();
    await expect(create({ name: 'Another' })).rejects.toThrow(
      PhoneNumberTakenError,
    );

    expect(assistants.created.size).toBe(1);
  });

  it('tells the engine about the new agent, with its webhook secret', async () => {
    const agent = await create();

    const upserted = outbox.rows.filter((m) => m.type === 'agent.upserted');
    expect(upserted).toHaveLength(1);
    const [message] = upserted;
    expect(message.payload).toMatchObject({
      external_id: agent.id,
      vapi_assistant_id: 'asst_1',
      business_id: 'usr_1',
      updated_at: NOW.toISOString(),
    });
    expect(message.secrets).toEqual({
      webhook_secret: assistants.created.get('asst_1'),
    });
    expect(message.payload).not.toHaveProperty('webhook_secret');
  });

  it('sends the business’s knowledge after the agent', async () => {
    await create();

    expect(outbox.rows.map((m) => m.type)).toEqual([
      'agent.upserted',
      'knowledge.snapshot',
    ]);
    expect(outbox.rows[1].payload).toEqual({
      business_id: 'usr_1',
      requested_at: NOW.toISOString(),
    });
    expect((await knowledgeSnapshots.find('usr_1'))?.requestedAt).toEqual(NOW);
  });

  it('tells the engine nothing when Vapi fails', async () => {
    assistants.failCreate = true;

    await expect(create()).rejects.toThrow(AgentNotLiveError);
    expect(outbox.rows).toHaveLength(0);
    await expect(knowledgeSnapshots.find('usr_1')).resolves.toBeNull();
  });
});
