import { ProcessedMessageRepository } from '@modules/messaging/infrastructure/repositories/processed-message.repository';

export class InMemoryProcessedMessageRepository extends ProcessedMessageRepository {
  readonly eventIds = new Set<string>();
  readonly processedAt = new Map<string, Date>();

  // Like the primary key with ON CONFLICT DO NOTHING.
  markProcessed(
    eventId: string,
    _type: string,
    processedAt: Date,
  ): Promise<boolean> {
    if (this.eventIds.has(eventId)) return Promise.resolve(false);
    this.eventIds.add(eventId);
    this.processedAt.set(eventId, processedAt);
    return Promise.resolve(true);
  }
}
