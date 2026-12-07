import { OutboxMessageEntity } from '@modules/messaging/domain/entities/outbox-message.entity';
import { OutboxRepository } from '@modules/messaging/infrastructure/repositories/outbox.repository';

// Does not check for an open transaction: that rule is the Drizzle
// repository's, checked against the real database.
export class InMemoryOutboxRepository extends OutboxRepository {
  readonly rows: OutboxMessageEntity[] = [];

  add(message: OutboxMessageEntity): Promise<void> {
    this.rows.push(message);
    return Promise.resolve();
  }
}
