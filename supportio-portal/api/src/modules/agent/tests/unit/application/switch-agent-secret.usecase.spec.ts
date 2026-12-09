import { AgentService } from '@modules/agent/application/services/agent.service';
import { AssistantService } from '@modules/agent/application/services/assistant.service';
import { RotateAgentSecretUseCase } from '@modules/agent/application/usecases/rotate-agent-secret.usecase';
import { SwitchAgentSecretUseCase } from '@modules/agent/application/usecases/switch-agent-secret.usecase';
import { AgentSecretSwitchHandler } from '@modules/agent/controllers/agent-secret-switch.handler';
import { AgentEntity } from '@modules/agent/domain/entities/agent.entity';
import { FakeAssistantRepository } from '@modules/agent/tests/fakes/fake-assistant.repository';
import { InMemoryAgentRepository } from '@modules/agent/tests/fakes/in-memory-agent.repository';
import { LocalMessageRegistry } from '@modules/messaging/application/registries/local-message.registry';
import { OutboxService } from '@modules/messaging/application/services/outbox.service';
import { QueueService } from '@modules/messaging/application/services/queue.service';
import { RelayOutboxUseCase } from '@modules/messaging/application/usecases/relay-outbox.usecase';
import { Envelope } from '@modules/messaging/domain/entities/outbox-message.entity';
import { QueueRepository } from '@modules/messaging/infrastructure/repositories/queue.repository';
import { InMemoryOutboxRepository } from '@modules/messaging/tests/fakes/in-memory-outbox.repository';
import { PhoneNumberService } from '@modules/phone_number/application/services/phone-number.service';
import { PhoneNumberEntity } from '@modules/phone_number/domain/entities/phone-number.entity';
import { InMemoryPhoneNumberRepository } from '@modules/phone_number/tests/fakes/in-memory-phone-number.repository';
import { TransactionRunner } from '@shared/transactions/transaction-runner';
import { TransactionService } from '@shared/transactions/transaction.service';

const CREATED_AT = new Date('2026-12-07T10:00:00Z');
const NOW = new Date('2026-12-08T10:00:00Z');
const at = (ms: number) => new Date(NOW.getTime() + ms);

class PassThroughRunner extends TransactionRunner {
  run<T>(work: () => Promise<T>): Promise<T> {
    return work();
  }
}

// SQS, which can be made to refuse for a while.
class FakeQueue extends QueueRepository {
  readonly sent: Envelope[] = [];
  down = false;

  send(envelope: Envelope): Promise<void> {
    if (this.down) return Promise.reject(new Error('SQS is down'));
    this.sent.push(envelope);
    return Promise.resolve();
  }
}

// A rotation followed through the real relay: the use case, its handler and
// the outbox, with fakes only at the edges.
describe('SwitchAgentSecretUseCase', () => {
  let agents: InMemoryAgentRepository;
  let assistants: FakeAssistantRepository;
  let outbox: InMemoryOutboxRepository;
  let queue: FakeQueue;
  let relay: RelayOutboxUseCase;
  let rotate: RotateAgentSecretUseCase;

  beforeEach(async () => {
    jest.useFakeTimers().setSystemTime(NOW);
    agents = new InMemoryAgentRepository();
    assistants = new FakeAssistantRepository();
    outbox = new InMemoryOutboxRepository();
    queue = new FakeQueue();
    const phoneNumbers = new InMemoryPhoneNumberRepository();
    const outboxService = new OutboxService(outbox);
    const agentService = new AgentService(agents);
    const assistantService = new AssistantService(assistants);

    rotate = new RotateAgentSecretUseCase(
      agentService,
      assistantService,
      new PhoneNumberService(phoneNumbers),
      outboxService,
      new TransactionService(new PassThroughRunner()),
    );
    const registry = new LocalMessageRegistry();
    new AgentSecretSwitchHandler(
      registry,
      new SwitchAgentSecretUseCase(
        agentService,
        assistantService,
        outboxService,
      ),
    ).onModuleInit();
    relay = new RelayOutboxUseCase(
      outboxService,
      new QueueService(queue),
      registry,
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
    const agent = AgentEntity.create(
      {
        id: 'agent_1',
        businessId: 'usr_1',
        phoneNumberId: 'pn_1',
        name: 'Front desk',
        systemPrompt: 'You answer calls for Acme.',
      },
      CREATED_AT,
    );
    agent.linkAssistant('asst_1');
    agent.markSynced();
    await agents.save(agent);
    assistants.created.set('asst_1', 'old-secret');
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const newSecret = () => outbox.rows[0].secrets!.webhook_secret;

  it('sends the engine the secret at once, and switches Vapi a minute later', async () => {
    await rotate.execute({ businessId: 'usr_1', agentId: 'agent_1' });
    const secret = newSecret();

    await relay.execute(NOW);
    expect(queue.sent.map((envelope) => envelope.type)).toEqual([
      'agent.upserted',
    ]);
    expect(queue.sent[0].payload.webhook_secret).toBe(secret);
    expect(assistants.created.get('asst_1')).toBe('old-secret');

    await relay.execute(at(60_000));
    expect(assistants.created.get('asst_1')).toBe(secret);
    // The switch never leaves the portal.
    expect(queue.sent).toHaveLength(1);
  });

  it('waits to switch Vapi until the engine has been sent the secret', async () => {
    await rotate.execute({ businessId: 'usr_1', agentId: 'agent_1' });
    const [upserted, switchSecret] = outbox.rows;
    const secret = newSecret();
    queue.down = true;

    // The snapshot keeps failing; the switch comes due and must not run.
    await relay.execute(NOW);
    await relay.execute(at(60_000));
    expect(assistants.created.get('asst_1')).toBe('old-secret');
    expect(outbox.stateOf(switchSecret.id)).toMatchObject({
      status: 'pending',
      lastError: 'The engine has not been sent the new secret yet.',
    });

    // SQS is back: the snapshot leaves first, then the switch runs.
    queue.down = false;
    await relay.execute(outbox.stateOf(upserted.id).availableAt);
    await relay.execute(outbox.stateOf(switchSecret.id).availableAt);
    expect(outbox.stateOf(upserted.id).status).toBe('sent');
    expect(assistants.created.get('asst_1')).toBe(secret);
  });

  it('clears the secret from both messages once they are done', async () => {
    await rotate.execute({ businessId: 'usr_1', agentId: 'agent_1' });

    await relay.execute(NOW);
    await relay.execute(at(60_000));

    for (const message of outbox.rows) {
      expect(outbox.stateOf(message.id)).toMatchObject({
        status: 'sent',
        secrets: null,
      });
    }
  });

  it('does nothing for an agent deleted before the switch', async () => {
    await rotate.execute({ businessId: 'usr_1', agentId: 'agent_1' });
    agents.rows.delete('agent_1');

    await relay.execute(NOW);
    await relay.execute(at(60_000));

    expect(assistants.created.get('asst_1')).toBe('old-secret');
    expect(
      outbox.rows.every((m) => outbox.stateOf(m.id).status === 'sent'),
    ).toBe(true);
  });
});
