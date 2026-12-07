import {
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';

import { RelayOutboxUseCase } from '@modules/messaging/application/usecases/relay-outbox.usecase';
import {
  RELAY_BATCH_SIZE,
  RELAY_POLL_MS,
} from '@modules/messaging/domain/constants/messaging.constants';

// The relay's entry point, as a controller is for a request: it only decides
// when the use case runs. Runs again at once while there is a backlog,
// otherwise waits; on shutdown it lets the batch in hand finish.
export class OutboxRelayScheduler
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(OutboxRelayScheduler.name);
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<void> | undefined;
  private stopped = false;

  constructor(
    private readonly relay: RelayOutboxUseCase,
    // Off unless asked for, so tests and extra API instances never relay.
    private readonly enabled: boolean,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.enabled) {
      this.logger.log('Outbox relay is off; messages wait in the outbox.');
      return;
    }
    this.schedule(0);
  }

  async onApplicationShutdown(): Promise<void> {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.running;
  }

  private schedule(delay: number): void {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      this.running = this.run();
    }, delay);
  }

  private async run(): Promise<void> {
    let taken = 0;
    try {
      taken = await this.relay.execute(new Date());
    } catch (error) {
      // Name and Postgres code only: a query error's message carries the SQL
      // and its parameters.
      const cause = (error as { cause?: { code?: string } }).cause;
      this.logger.error(
        `Outbox relay run failed: ${error instanceof Error ? error.name : 'unknown'}${cause?.code ? ` (${cause.code})` : ''}`,
      );
    }
    this.schedule(taken === RELAY_BATCH_SIZE ? 0 : RELAY_POLL_MS);
  }
}
