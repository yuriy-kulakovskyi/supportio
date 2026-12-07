import { Logger } from '@nestjs/common';

import { RelayOutboxUseCase } from '@modules/messaging/application/usecases/relay-outbox.usecase';
import { OutboxRelayScheduler } from '@modules/messaging/controllers/outbox-relay.scheduler';
import {
  RELAY_BATCH_SIZE,
  RELAY_POLL_MS,
} from '@modules/messaging/domain/constants/messaging.constants';

describe('OutboxRelayScheduler', () => {
  let execute: jest.Mock<Promise<number>, [Date]>;
  let logged: jest.SpyInstance;

  const scheduler = (enabled = true) =>
    new OutboxRelayScheduler(
      { execute } as unknown as RelayOutboxUseCase,
      enabled,
    );

  beforeEach(() => {
    jest.useFakeTimers();
    execute = jest.fn<Promise<number>, [Date]>().mockResolvedValue(0);
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    logged = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('never runs when the relay is off', async () => {
    scheduler(false).onApplicationBootstrap();

    await jest.advanceTimersByTimeAsync(10 * RELAY_POLL_MS);

    expect(execute).not.toHaveBeenCalled();
  });

  it('runs at start, then once per poll interval while there is no backlog', async () => {
    const relay = scheduler();
    relay.onApplicationBootstrap();

    await jest.advanceTimersByTimeAsync(0);
    expect(execute).toHaveBeenCalledTimes(1);

    await jest.advanceTimersByTimeAsync(RELAY_POLL_MS);
    expect(execute).toHaveBeenCalledTimes(2);

    await relay.onApplicationShutdown();
  });

  it('runs again at once while batches come back full', async () => {
    execute
      .mockResolvedValueOnce(RELAY_BATCH_SIZE)
      .mockResolvedValueOnce(RELAY_BATCH_SIZE)
      .mockResolvedValue(3);
    const relay = scheduler();
    relay.onApplicationBootstrap();

    // Node runs a zero delay after 1 ms; a full batch is followed at once.
    await jest.advanceTimersByTimeAsync(0);
    await jest.advanceTimersByTimeAsync(1);
    await jest.advanceTimersByTimeAsync(1);

    expect(execute).toHaveBeenCalledTimes(3);
    // The third batch was not full: the next run waits for the poll interval.
    await jest.advanceTimersByTimeAsync(RELAY_POLL_MS - 1);
    expect(execute).toHaveBeenCalledTimes(3);
    await relay.onApplicationShutdown();
  });

  it('keeps running after a failed run, and logs it without the message', async () => {
    const failure = Object.assign(new Error('Failed query: secret params'), {
      cause: { code: '57P01' },
    });
    execute.mockRejectedValueOnce(failure).mockResolvedValue(0);
    const relay = scheduler();
    relay.onApplicationBootstrap();

    await jest.advanceTimersByTimeAsync(0);
    await jest.advanceTimersByTimeAsync(RELAY_POLL_MS);

    expect(execute).toHaveBeenCalledTimes(2);
    expect(logged).toHaveBeenCalledWith(
      'Outbox relay run failed: Error (57P01)',
    );
    await relay.onApplicationShutdown();
  });

  it('lets the batch in hand finish on shutdown, then stops', async () => {
    let finish: (taken: number) => void = () => undefined;
    execute.mockImplementationOnce(
      () => new Promise<number>((resolve) => (finish = resolve)),
    );
    const relay = scheduler();
    relay.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(0);

    let stopped = false;
    const shutdown = relay.onApplicationShutdown().then(() => {
      stopped = true;
    });
    await jest.advanceTimersByTimeAsync(0);
    expect(stopped).toBe(false);

    finish(1);
    await shutdown;
    await jest.advanceTimersByTimeAsync(10 * RELAY_POLL_MS);

    expect(stopped).toBe(true);
    expect(execute).toHaveBeenCalledTimes(1);
  });
});
