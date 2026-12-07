import { OutboxStatus } from '@modules/messaging/domain/constants/messaging.constants';
import { OutboxMessageEntity } from '@modules/messaging/domain/entities/outbox-message.entity';

export abstract class OutboxRepository {
  // Only inside an open transaction: the message must commit or roll back
  // with the change that caused it.
  abstract add(message: OutboxMessageEntity): Promise<void>;

  // Null for an unknown id.
  abstract findStatus(id: string): Promise<OutboxStatus | null>;

  // Pending messages that are due and not held by another relay, oldest
  // first, held until `now` plus the lease. Never the same row to two relays.
  abstract claimBatch(limit: number, now: Date): Promise<OutboxMessageEntity[]>;

  // Both clear the secrets in the same write: a message that is done keeps
  // none.
  abstract markSent(id: string, now: Date): Promise<void>;
  abstract markFailed(
    id: string,
    attempts: number,
    error: string,
  ): Promise<void>;

  // Back to pending, due again at `availableAt`; the secrets stay for the
  // next attempt.
  abstract markRetry(
    id: string,
    attempts: number,
    error: string,
    availableAt: Date,
  ): Promise<void>;
}
