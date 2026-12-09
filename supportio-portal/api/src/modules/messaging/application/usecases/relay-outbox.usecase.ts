import { Injectable } from '@nestjs/common';

import { LocalMessageRegistry } from '@modules/messaging/application/registries/local-message.registry';
import { OutboxService } from '@modules/messaging/application/services/outbox.service';
import { QueueService } from '@modules/messaging/application/services/queue.service';
import {
  LAST_ERROR_MAX_LENGTH,
  MAX_SEND_ATTEMPTS,
  RELAY_BATCH_SIZE,
  RETRY_BASE_DELAY_MS,
  RETRY_MAX_DELAY_MS,
} from '@modules/messaging/domain/constants/messaging.constants';
import { OutboxMessageEntity } from '@modules/messaging/domain/entities/outbox-message.entity';

// Sends what the outbox holds to the call engine, or runs it here when a
// module registered a local handler for its type. At least once: a relay that dies between the
// send and the mark sends that message again after its lease, with the same
// event_id, and the engine drops the duplicate.
@Injectable()
export class RelayOutboxUseCase {
  constructor(
    private readonly outbox: OutboxService,
    private readonly queue: QueueService,
    private readonly local: LocalMessageRegistry,
  ) {}

  // Returns how many messages it took, so the caller can run again at once
  // while there is a backlog.
  async execute(now: Date): Promise<number> {
    const batch = await this.outbox.claimBatch(RELAY_BATCH_SIZE, now);
    for (const message of batch) {
      await this.relay(message, now);
    }
    return batch.length;
  }

  // One message's failure is recorded on it and never stops the others.
  private async relay(message: OutboxMessageEntity, now: Date): Promise<void> {
    try {
      const envelope = message.toEnvelope();
      const local = this.local.handlerFor(message.type);
      await (local ? local(envelope) : this.queue.send(envelope));
    } catch (error) {
      const attempts = message.attempts + 1;
      const reason = describe(error);
      if (attempts >= MAX_SEND_ATTEMPTS) {
        await this.outbox.markFailed(message.id, attempts, reason);
      } else {
        await this.outbox.markRetry(
          message.id,
          attempts,
          reason,
          new Date(now.getTime() + retryDelay(attempts)),
        );
      }
      return;
    }
    await this.outbox.markSent(message.id, now);
  }
}

function retryDelay(attempts: number): number {
  return Math.min(
    RETRY_BASE_DELAY_MS * 2 ** (attempts - 1),
    RETRY_MAX_DELAY_MS,
  );
}

// Error messages from the queue never carry the payload, so they are safe
// to keep; the length cap keeps a runaway one from filling the row.
function describe(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.slice(0, LAST_ERROR_MAX_LENGTH);
}
