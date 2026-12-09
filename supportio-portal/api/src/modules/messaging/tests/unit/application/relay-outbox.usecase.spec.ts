import { LocalMessageRegistry } from '@modules/messaging/application/registries/local-message.registry';
import { OutboxService } from '@modules/messaging/application/services/outbox.service';
import { QueueService } from '@modules/messaging/application/services/queue.service';
import { RelayOutboxUseCase } from '@modules/messaging/application/usecases/relay-outbox.usecase';
import { MAX_SEND_ATTEMPTS } from '@modules/messaging/domain/constants/messaging.constants';
import { Envelope } from '@modules/messaging/domain/entities/outbox-message.entity';
import { QueueRepository } from '@modules/messaging/infrastructure/repositories/queue.repository';
import { InMemoryOutboxRepository } from '@modules/messaging/tests/fakes/in-memory-outbox.repository';

const NOW = new Date('2026-12-07T10:00:00Z');
const at = (ms: number) => new Date(NOW.getTime() + ms);

// Accepts every envelope, or fails the ones whose type is listed.
class FakeQueue extends QueueRepository {
  readonly sent: Envelope[] = [];
  readonly failing = new Set<string>();

  send(envelope: Envelope): Promise<void> {
    if (this.failing.has(envelope.type)) {
      return Promise.reject(new Error('SQS is down'));
    }
    this.sent.push(envelope);
    return Promise.resolve();
  }
}

describe('RelayOutboxUseCase', () => {
  let outbox: InMemoryOutboxRepository;
  let queue: FakeQueue;
  let service: OutboxService;
  let local: LocalMessageRegistry;
  let relay: RelayOutboxUseCase;

  const enqueue = (type = 'agent.upserted', secrets?: Record<string, string>) =>
    service.enqueue(
      { type, payload: { external_id: 'agent_1' }, secrets },
      NOW,
    );

  beforeEach(() => {
    outbox = new InMemoryOutboxRepository();
    queue = new FakeQueue();
    service = new OutboxService(outbox);
    local = new LocalMessageRegistry();
    relay = new RelayOutboxUseCase(service, new QueueService(queue), local);
  });

  it('sends a message once, with the Phase 3 envelope and its secrets merged in', async () => {
    const message = await enqueue('agent.upserted', {
      webhook_secret: 'raw-secret',
    });

    await expect(relay.execute(NOW)).resolves.toBe(1);
    await expect(relay.execute(at(1))).resolves.toBe(0);

    expect(queue.sent).toEqual([
      {
        event_id: message.id,
        type: 'agent.upserted',
        version: 1,
        occurred_at: NOW.toISOString(),
        payload: { external_id: 'agent_1', webhook_secret: 'raw-secret' },
      },
    ]);
    expect(outbox.stateOf(message.id)).toMatchObject({
      status: 'sent',
      sentAt: NOW,
      secrets: null,
    });
  });

  it('retries a failed send later, with the same event id and its secrets', async () => {
    const message = await enqueue('agent.upserted', { webhook_secret: 's' });
    queue.failing.add('agent.upserted');

    await relay.execute(NOW);

    expect(outbox.stateOf(message.id)).toMatchObject({
      status: 'pending',
      attempts: 1,
      lastError: 'SQS is down',
      availableAt: at(5_000),
      secrets: { webhook_secret: 's' },
    });
    // Not due yet: nothing is sent before the delay.
    await expect(relay.execute(at(4_999))).resolves.toBe(0);

    queue.failing.clear();
    await relay.execute(at(5_000));

    expect(queue.sent.map((envelope) => envelope.event_id)).toEqual([
      message.id,
    ]);
    expect(outbox.stateOf(message.id).status).toBe('sent');
  });

  it('doubles the delay after each failure, up to 15 minutes', async () => {
    const message = await enqueue();
    queue.failing.add('agent.upserted');
    const delays: number[] = [];

    let now = NOW;
    for (let attempt = 1; attempt < MAX_SEND_ATTEMPTS; attempt++) {
      await relay.execute(now);
      const { availableAt } = outbox.stateOf(message.id);
      delays.push(availableAt.getTime() - now.getTime());
      now = availableAt;
    }

    expect(delays).toEqual([
      5_000, 10_000, 20_000, 40_000, 80_000, 160_000, 320_000, 640_000, 900_000,
    ]);
  });

  it('marks the message failed after the last attempt and clears its secrets', async () => {
    const message = await enqueue('agent.upserted', { webhook_secret: 's' });
    queue.failing.add('agent.upserted');

    for (let attempt = 0; attempt < MAX_SEND_ATTEMPTS; attempt++) {
      await relay.execute(outbox.stateOf(message.id).availableAt);
    }

    expect(outbox.stateOf(message.id)).toMatchObject({
      status: 'failed',
      attempts: MAX_SEND_ATTEMPTS,
      secrets: null,
    });
    await expect(relay.execute(at(86_400_000))).resolves.toBe(0);
  });

  it('keeps sending the rest of the batch when one message fails', async () => {
    const failing = await enqueue('knowledge.updated');
    const fine = await enqueue('agent.upserted');
    queue.failing.add('knowledge.updated');

    await expect(relay.execute(NOW)).resolves.toBe(2);

    expect(outbox.stateOf(failing.id).status).toBe('pending');
    expect(outbox.stateOf(fine.id).status).toBe('sent');
  });

  it('never takes a message another relay holds, until its lease runs out', async () => {
    await enqueue();
    // Another relay claimed it and died before marking it.
    await outbox.claimBatch(20, NOW);

    await expect(relay.execute(at(1))).resolves.toBe(0);
    await expect(relay.execute(at(60_001))).resolves.toBe(1);
  });

  it('keeps no more of an error than 500 characters', async () => {
    const message = await enqueue();
    jest
      .spyOn(queue, 'send')
      .mockRejectedValueOnce(new Error('x'.repeat(2_000)));

    await relay.execute(NOW);

    expect(outbox.stateOf(message.id).lastError).toHaveLength(500);
  });

  describe('local messages', () => {
    it('runs a registered type here, with its secrets, and never sends it', async () => {
      const handled: Envelope[] = [];
      local.register('agent.secret-switch', (envelope) => {
        handled.push(envelope);
        return Promise.resolve();
      });
      const message = await service.enqueue(
        {
          type: 'agent.secret-switch',
          payload: { agent_id: 'agent_1' },
          secrets: { webhook_secret: 'raw-secret' },
        },
        NOW,
      );

      await relay.execute(NOW);

      expect(queue.sent).toEqual([]);
      expect(handled.map((envelope) => envelope.payload)).toEqual([
        { agent_id: 'agent_1', webhook_secret: 'raw-secret' },
      ]);
      expect(outbox.stateOf(message.id)).toMatchObject({
        status: 'sent',
        secrets: null,
      });
    });

    it('retries a handler that throws, keeping its secrets', async () => {
      let ready = false;
      local.register('agent.secret-switch', () =>
        ready ? Promise.resolve() : Promise.reject(new Error('not yet')),
      );
      const message = await service.enqueue(
        {
          type: 'agent.secret-switch',
          payload: {},
          secrets: { webhook_secret: 's' },
        },
        NOW,
      );

      await relay.execute(NOW);
      expect(outbox.stateOf(message.id)).toMatchObject({
        status: 'pending',
        lastError: 'not yet',
        secrets: { webhook_secret: 's' },
      });

      ready = true;
      await relay.execute(at(5_000));
      expect(outbox.stateOf(message.id).status).toBe('sent');
    });

    it('waits until a delayed message is due', async () => {
      local.register('agent.secret-switch', () => Promise.resolve());
      await service.enqueue(
        { type: 'agent.secret-switch', payload: {}, availableAt: at(60_000) },
        NOW,
      );

      await expect(relay.execute(at(59_999))).resolves.toBe(0);
      await expect(relay.execute(at(60_000))).resolves.toBe(1);
    });

    it('refuses two handlers for one type', () => {
      local.register('agent.secret-switch', () => Promise.resolve());

      expect(() =>
        local.register('agent.secret-switch', () => Promise.resolve()),
      ).toThrow('already registered');
    });
  });
});
