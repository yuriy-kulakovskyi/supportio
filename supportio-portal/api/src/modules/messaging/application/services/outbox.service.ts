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
}
