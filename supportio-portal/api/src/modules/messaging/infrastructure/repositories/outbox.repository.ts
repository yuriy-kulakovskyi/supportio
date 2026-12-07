import { OutboxMessageEntity } from '@modules/messaging/domain/entities/outbox-message.entity';

export abstract class OutboxRepository {
  // Only inside an open transaction: the message must commit or roll back
  // with the change that caused it.
  abstract add(message: OutboxMessageEntity): Promise<void>;
}
