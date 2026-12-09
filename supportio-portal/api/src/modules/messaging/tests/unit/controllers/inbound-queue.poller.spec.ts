import { Logger } from '@nestjs/common';

import {
  ConsumeInboundMessagesUseCase,
  InboundResult,
} from '@modules/messaging/application/usecases/consume-inbound-messages.usecase';
import { InboundQueuePoller } from '@modules/messaging/controllers/inbound-queue.poller';
import { INBOUND_RETRY_MS } from '@modules/messaging/domain/constants/messaging.constants';

const result = (overrides: Partial<InboundResult>): InboundResult => ({
  messageId: 'm-1',
  eventId: 'e-1',
  type: 'call.recorded',
  outcome: 'handled',
  errorName: null,
  ...overrides,
});

describe('InboundQueuePoller', () => {
  let execute: jest.Mock<Promise<InboundResult[]>, [Date, AbortSignal]>;
  let warned: jest.SpyInstance;
  let errored: jest.SpyInstance;

  const poller = (enabled = true) =>
    new InboundQueuePoller(
      { execute } as unknown as ConsumeInboundMessagesUseCase,
      enabled,
    );

  beforeEach(() => {
    jest.useFakeTimers();
    execute = jest
      .fn<Promise<InboundResult[]>, [Date, AbortSignal]>()
      .mockResolvedValue([]);
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    warned = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    errored = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('never runs when no queue is configured', async () => {
    poller(false).onApplicationBootstrap();

    await jest.advanceTimersByTimeAsync(10 * INBOUND_RETRY_MS);

    expect(execute).not.toHaveBeenCalled();
  });

  it('receives again at once after each batch', async () => {
    const start = Date.now();
    const p = poller();
    p.onApplicationBootstrap();

    // Each step fires the one timer the previous run scheduled, with no
    // time passing: no delay between batches.
    await jest.runOnlyPendingTimersAsync();
    await jest.runOnlyPendingTimersAsync();
    await jest.runOnlyPendingTimersAsync();

    expect(execute).toHaveBeenCalledTimes(3);
    // Fake timers count a 0 ms delay as 1 ms.
    expect(Date.now() - start).toBeLessThan(INBOUND_RETRY_MS);
    await p.onApplicationShutdown();
  });

  it('waits before the next receive after a failed run, and logs no message', async () => {
    const error = Object.assign(new Error('secret sql'), {
      name: 'TimeoutError',
    });
    execute.mockRejectedValueOnce(error);
    const p = poller();
    p.onApplicationBootstrap();

    await jest.advanceTimersByTimeAsync(0);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(errored).toHaveBeenCalledWith(
      'Inbound queue run failed: TimeoutError',
    );

    await jest.advanceTimersByTimeAsync(INBOUND_RETRY_MS - 1);
    expect(execute).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(execute).toHaveBeenCalledTimes(2);

    await p.onApplicationShutdown();
  });

  it('cancels the wait on shutdown and logs nothing for it', async () => {
    execute.mockImplementation(
      (_now, signal) =>
        new Promise((_, reject) =>
          signal.addEventListener('abort', () =>
            reject(Object.assign(new Error(), { name: 'AbortError' })),
          ),
        ),
    );
    const p = poller();
    p.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(0);

    await p.onApplicationShutdown();
    await jest.advanceTimersByTimeAsync(10 * INBOUND_RETRY_MS);

    expect(execute).toHaveBeenCalledTimes(1);
    expect(errored).not.toHaveBeenCalled();
  });

  it('logs what came of each message by ids only', async () => {
    execute.mockResolvedValueOnce([
      result({ outcome: 'unreadable', eventId: null, type: null }),
      result({ outcome: 'unknown_type', type: 'call.other' }),
      result({ outcome: 'failed', errorName: 'TypeError' }),
      result({ outcome: 'handled', errorName: 'Error' }),
    ]);
    const p = poller();
    p.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(0);
    await p.onApplicationShutdown();

    expect(warned).toHaveBeenCalledWith(
      'message (SQS m-1) is unreadable; left for the DLQ.',
    );
    expect(warned).toHaveBeenCalledWith(
      'call.other e-1 has no handler; left for the DLQ.',
    );
    expect(errored).toHaveBeenCalledWith(
      'call.recorded e-1 failed (TypeError); left for SQS to retry.',
    );
    expect(warned).toHaveBeenCalledWith(
      'call.recorded e-1 was handled, but its delete failed (Error); it will come back as a duplicate.',
    );
  });
});
