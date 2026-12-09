import {
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';

import {
  ConsumeInboundMessagesUseCase,
  InboundResult,
} from '@modules/messaging/application/usecases/consume-inbound-messages.usecase';
import { INBOUND_RETRY_MS } from '@modules/messaging/domain/constants/messaging.constants';

// The inbound queue's entry point, as a controller is for a request: it
// decides when the use case runs and logs what came of each message. The
// long poll is the wait, so it receives again at once; on shutdown it cancels
// the wait and lets the batch in hand finish.
export class InboundQueuePoller
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(InboundQueuePoller.name);
  private readonly abort = new AbortController();
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<void> | undefined;
  private stopped = false;

  constructor(
    private readonly consume: ConsumeInboundMessagesUseCase,
    // Off unless a queue is configured, so tests and extra instances never
    // consume.
    private readonly enabled: boolean,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.enabled) {
      this.logger.log('Inbound queue is off; no messages are consumed.');
      return;
    }
    this.logger.log('Consuming the inbound queue.');
    this.schedule(0);
  }

  async onApplicationShutdown(): Promise<void> {
    this.stopped = true;
    clearTimeout(this.timer);
    this.abort.abort();
    await this.running;
  }

  private schedule(delay: number): void {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      this.running = this.run();
    }, delay);
  }

  private async run(): Promise<void> {
    let delay = 0;
    try {
      const results = await this.consume.execute(new Date(), this.abort.signal);
      results.forEach((result) => this.report(result));
    } catch (error) {
      // Cancelled by shutdown: nothing went wrong.
      if (this.stopped) return;
      // Name and code only, as the relay does: a query error's message
      // carries the SQL and its parameters.
      const cause = (error as { cause?: { code?: string } }).cause;
      this.logger.error(
        `Inbound queue run failed: ${error instanceof Error ? error.name : 'unknown'}${cause?.code ? ` (${cause.code})` : ''}`,
      );
      delay = INBOUND_RETRY_MS;
    }
    this.schedule(delay);
  }

  // Ids, outcome and error name only: the body carries transcripts and
  // phone numbers.
  private report(result: InboundResult): void {
    const what = `${result.type ?? 'message'} ${result.eventId ?? `(SQS ${result.messageId})`}`;
    switch (result.outcome) {
      case 'handled':
      case 'duplicate':
        if (result.errorName) {
          this.logger.warn(
            `${what} was ${result.outcome}, but its delete failed (${result.errorName}); it will come back as a duplicate.`,
          );
        } else {
          this.logger.log(`${what} ${result.outcome}.`);
        }
        return;
      case 'unreadable':
        this.logger.warn(`${what} is unreadable; left for the DLQ.`);
        return;
      case 'unknown_type':
        this.logger.warn(`${what} has no handler; left for the DLQ.`);
        return;
      case 'failed':
        this.logger.error(
          `${what} failed (${result.errorName}); left for SQS to retry.`,
        );
        return;
    }
  }
}
