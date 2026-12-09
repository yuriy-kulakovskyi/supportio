import { InboundMessageRegistry } from '@modules/messaging/application/registries/inbound-message.registry';
import { InboxService } from '@modules/messaging/application/services/inbox.service';
import { ConsumeInboundMessagesUseCase } from '@modules/messaging/application/usecases/consume-inbound-messages.usecase';
import { Envelope } from '@modules/messaging/domain/entities/outbox-message.entity';
import { InMemoryInboundQueueRepository } from '@modules/messaging/tests/fakes/in-memory-inbound-queue.repository';
import { InMemoryProcessedMessageRepository } from '@modules/messaging/tests/fakes/in-memory-processed-message.repository';
import { TransactionRunner } from '@shared/transactions/transaction-runner';
import { TransactionService } from '@shared/transactions/transaction.service';

const POLL_STARTED = new Date('2026-12-09T12:00:00Z');
const RECEIVED = new Date('2026-12-09T12:00:19Z');
const EVENT_A = '5d1f0c3a-0000-4000-8000-00000000000a';
const EVENT_B = '5d1f0c3a-0000-4000-8000-00000000000b';

// Rolls the processed record back when the work throws, as Postgres would.
class SnapshotRunner extends TransactionRunner {
  constructor(private readonly processed: InMemoryProcessedMessageRepository) {
    super();
  }

  async run<T>(work: () => Promise<T>): Promise<T> {
    const before = new Set(this.processed.eventIds);
    try {
      return await work();
    } catch (error) {
      this.processed.eventIds.clear();
      before.forEach((id) => this.processed.eventIds.add(id));
      throw error;
    }
  }
}

const envelope = (eventId: string, type = 'call.recorded') => ({
  event_id: eventId,
  type,
  version: 1,
  occurred_at: '2026-12-09T11:59:00+00:00',
  payload: { call_id: 'c1' },
});

const message = (id: string, body: unknown) => ({
  messageId: `m-${id}`,
  receiptHandle: `r-${id}`,
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

describe('ConsumeInboundMessagesUseCase', () => {
  let queue: InMemoryInboundQueueRepository;
  let processed: InMemoryProcessedMessageRepository;
  let registry: InboundMessageRegistry;
  let handled: Envelope[];
  let useCase: ConsumeInboundMessagesUseCase;

  beforeEach(() => {
    queue = new InMemoryInboundQueueRepository();
    processed = new InMemoryProcessedMessageRepository();
    registry = new InboundMessageRegistry();
    handled = [];
    registry.register('call.recorded', (received) => {
      handled.push(received);
      return Promise.resolve();
    });
    useCase = new ConsumeInboundMessagesUseCase(
      new InboxService(queue, processed),
      registry,
      new TransactionService(new SnapshotRunner(processed)),
    );
  });

  it('runs the handler and deletes the message', async () => {
    queue.messages = [message('a', envelope(EVENT_A))];

    const [result] = await useCase.execute();

    expect(result).toEqual({
      messageId: 'm-a',
      eventId: EVENT_A,
      type: 'call.recorded',
      outcome: 'handled',
      errorName: null,
    });
    expect(handled).toEqual([envelope(EVENT_A)]);
    expect(queue.deleted).toEqual(['r-a']);
    expect(processed.eventIds.has(EVENT_A)).toBe(true);
  });

  it('deletes a duplicate without running the handler again', async () => {
    queue.messages = [message('a', envelope(EVENT_A))];
    await useCase.execute();
    queue.messages = [message('a2', envelope(EVENT_A))];

    const [result] = await useCase.execute();

    expect(result.outcome).toBe('duplicate');
    expect(handled).toHaveLength(1);
    expect(queue.deleted).toEqual(['r-a', 'r-a2']);
  });

  it.each([
    ['a body that is not JSON', 'not json'],
    ['a body without the envelope', { hello: 'world' }],
    ['another envelope version', { ...envelope(EVENT_A), version: 2 }],
  ])('leaves %s on the queue', async (_, body) => {
    queue.messages = [message('a', body)];

    const [result] = await useCase.execute();

    expect(result).toMatchObject({ outcome: 'unreadable', eventId: null });
    expect(queue.deleted).toEqual([]);
    expect(processed.eventIds.size).toBe(0);
  });

  it('leaves a type no module handles on the queue', async () => {
    queue.messages = [message('a', envelope(EVENT_A, 'call.unknown'))];

    const [result] = await useCase.execute();

    expect(result).toMatchObject({
      outcome: 'unknown_type',
      eventId: EVENT_A,
      type: 'call.unknown',
    });
    expect(queue.deleted).toEqual([]);
  });

  it('leaves a message whose handler failed, and forgets it was seen', async () => {
    registry.register('call.failing', () =>
      Promise.reject(new TypeError('database down')),
    );
    queue.messages = [message('a', envelope(EVENT_A, 'call.failing'))];

    const [result] = await useCase.execute();

    expect(result).toMatchObject({ outcome: 'failed', errorName: 'TypeError' });
    expect(queue.deleted).toEqual([]);
    // Rolled back, so the retry runs the handler instead of skipping it.
    expect(processed.eventIds.has(EVENT_A)).toBe(false);
  });

  it('goes on with the batch after a bad message', async () => {
    queue.messages = [
      message('bad', 'not json'),
      message('b', envelope(EVENT_B)),
    ];

    const results = await useCase.execute();

    expect(results.map((r) => r.outcome)).toEqual(['unreadable', 'handled']);
    expect(queue.deleted).toEqual(['r-b']);
  });

  it('reports a failed delete and keeps the message processed', async () => {
    queue.failDelete = true;
    queue.messages = [message('a', envelope(EVENT_A))];

    const [result] = await useCase.execute();

    expect(result).toMatchObject({ outcome: 'handled', errorName: 'Error' });
    expect(processed.eventIds.has(EVENT_A)).toBe(true);
  });

  it('stamps a message when it is handled, not when the poll began', async () => {
    jest.useFakeTimers({ now: POLL_STARTED });
    const batch = [message('a', envelope(EVENT_A))];
    // The long poll returns once a message arrives, seconds later.
    jest.spyOn(queue, 'receive').mockImplementation(() => {
      jest.setSystemTime(RECEIVED);
      return Promise.resolve(batch);
    });

    try {
      await useCase.execute();
    } finally {
      jest.useRealTimers();
    }

    expect(processed.processedAt.get(EVENT_A)).toEqual(RECEIVED);
  });
});
