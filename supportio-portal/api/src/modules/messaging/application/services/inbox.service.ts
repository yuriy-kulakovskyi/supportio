import { Injectable } from '@nestjs/common';

import {
  InboundQueueRepository,
  ReceivedMessage,
} from '@modules/messaging/infrastructure/repositories/inbound-queue.repository';
import { ProcessedMessageRepository } from '@modules/messaging/infrastructure/repositories/processed-message.repository';

// Messages from the call engine: the queue they arrive on, and the record of
// those already processed.
@Injectable()
export class InboxService {
  constructor(
    private readonly queue: InboundQueueRepository,
    private readonly processed: ProcessedMessageRepository,
  ) {}

  receive(signal?: AbortSignal): Promise<ReceivedMessage[]> {
    return this.queue.receive(signal);
  }

  delete(receiptHandle: string): Promise<void> {
    return this.queue.delete(receiptHandle);
  }

  markProcessed(eventId: string, type: string, now: Date): Promise<boolean> {
    return this.processed.markProcessed(eventId, type, now);
  }
}
