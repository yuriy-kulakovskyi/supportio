import { OutboxService } from '@modules/messaging/application/services/outbox.service';
import { InMemoryOutboxRepository } from '@modules/messaging/tests/fakes/in-memory-outbox.repository';

const NOW = new Date('2026-12-07T10:00:00Z');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe('OutboxService', () => {
  let outbox: InMemoryOutboxRepository;
  let service: OutboxService;

  beforeEach(() => {
    outbox = new InMemoryOutboxRepository();
    service = new OutboxService(outbox);
  });

  it('queues a pending message with the Phase 3 envelope fields', async () => {
    const message = await service.enqueue(
      { type: 'agent.upserted', payload: { external_id: 'agent_1' } },
      NOW,
    );

    expect(outbox.rows).toEqual([message]);
    expect(message.id).toMatch(UUID);
    expect(message.type).toBe('agent.upserted');
    expect(message.version).toBe(1);
    expect(message.payload).toEqual({ external_id: 'agent_1' });
    expect(message.occurredAt).toBe(NOW);
    expect(message.createdAt).toBe(NOW);
    expect(message.status).toBe('pending');
    expect(message.attempts).toBe(0);
    expect(message.availableAt).toBe(NOW);
    expect(message.sentAt).toBeNull();
  });

  it('gives every message its own event id', async () => {
    const first = await service.enqueue({ type: 't', payload: {} }, NOW);
    const second = await service.enqueue({ type: 't', payload: {} }, NOW);

    expect(first.id).not.toBe(second.id);
  });

  it('keeps secrets apart from the payload', async () => {
    const message = await service.enqueue(
      {
        type: 'agent.upserted',
        payload: { external_id: 'agent_1' },
        secrets: { webhook_secret: 'raw-secret' },
      },
      NOW,
    );

    expect(message.secrets).toEqual({ webhook_secret: 'raw-secret' });
    expect(JSON.stringify(message.payload)).not.toContain('raw-secret');
  });

  it('stores no secrets column for an empty set', async () => {
    const message = await service.enqueue(
      { type: 't', payload: {}, secrets: {} },
      NOW,
    );

    expect(message.secrets).toBeNull();
  });

  it('refuses a secret that would replace a payload field', async () => {
    await expect(
      service.enqueue(
        {
          type: 'agent.upserted',
          payload: { webhook_secret: null },
          secrets: { webhook_secret: 'raw-secret' },
        },
        NOW,
      ),
    ).rejects.toThrow('clashes with a payload field');
    expect(outbox.rows).toEqual([]);
  });

  it('refuses a message without a type', async () => {
    await expect(
      service.enqueue({ type: ' ', payload: {} }, NOW),
    ).rejects.toThrow('needs a type');
  });

  it('copies the payload, so later edits by the caller never change it', async () => {
    const payload: Record<string, unknown> = { name: 'Front desk' };
    const message = await service.enqueue({ type: 't', payload }, NOW);

    payload.name = 'Changed';

    expect(message.payload).toEqual({ name: 'Front desk' });
  });

  it('can hold a message back until a later time', async () => {
    const later = new Date('2026-12-07T10:01:00Z');

    const message = await service.enqueue(
      { type: 't', payload: {}, availableAt: later },
      NOW,
    );

    expect(message.availableAt).toBe(later);
    expect(message.createdAt).toBe(NOW);
  });

  it('tells whether a message has been sent', async () => {
    const message = await service.enqueue({ type: 't', payload: {} }, NOW);

    await expect(service.isSent(message.id)).resolves.toBe(false);
    await outbox.markSent(message.id, NOW);
    await expect(service.isSent(message.id)).resolves.toBe(true);
    await expect(service.isSent('unknown')).resolves.toBe(false);
  });
});
