import { ProcessedMessageRepository } from '@modules/messaging/infrastructure/repositories/processed-message.repository';

export class InMemoryProcessedMessageRepository extends ProcessedMessageRepository {
  readonly eventIds = new Set<string>();

  // Like the primary key with ON CONFLICT DO NOTHING.
  markProcessed(eventId: string): Promise<boolean> {
    if (this.eventIds.has(eventId)) return Promise.resolve(false);
    this.eventIds.add(eventId);
    return Promise.resolve(true);
  }
}
