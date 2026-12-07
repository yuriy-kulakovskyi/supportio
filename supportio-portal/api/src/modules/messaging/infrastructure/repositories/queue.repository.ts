import { Envelope } from '@modules/messaging/domain/entities/outbox-message.entity';

// The queue the call engine reads (SQS). Throws when the message was not
// accepted, so the relay retries it.
export abstract class QueueRepository {
  abstract send(envelope: Envelope): Promise<void>;
}
