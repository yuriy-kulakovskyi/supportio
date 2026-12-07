import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import {
  NewOutboxMessage,
  OutboxMessageEntity,
} from '@modules/messaging/domain/entities/outbox-message.entity';
import { OutboxRepository } from '@modules/messaging/infrastructure/repositories/outbox.repository';

@Injectable()
export class OutboxService {
  constructor(private readonly outbox: OutboxRepository) {}

  // Call inside `TransactionService.run`, next to the change the message is
  // about: outside a transaction the repository refuses it.
  async enqueue(
    message: Omit<NewOutboxMessage, 'id'>,
    now: Date,
  ): Promise<OutboxMessageEntity> {
    const queued = OutboxMessageEntity.create(
      { ...message, id: randomUUID() },
      now,
    );
    await this.outbox.add(queued);
    return queued;
  }

  // Whether the message has left the outbox, so a later step can wait for it.
  async isSent(id: string): Promise<boolean> {
    return (await this.outbox.findStatus(id)) === 'sent';
  }

  claimBatch(limit: number, now: Date): Promise<OutboxMessageEntity[]> {
    return this.outbox.claimBatch(limit, now);
  }

  markSent(id: string, now: Date): Promise<void> {
    return this.outbox.markSent(id, now);
  }

  markRetry(
    id: string,
    attempts: number,
    error: string,
    availableAt: Date,
  ): Promise<void> {
    return this.outbox.markRetry(id, attempts, error, availableAt);
  }

  markFailed(id: string, attempts: number, error: string): Promise<void> {
    return this.outbox.markFailed(id, attempts, error);
  }
}
