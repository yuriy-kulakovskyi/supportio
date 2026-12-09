import {
  InboundQueueRepository,
  ReceivedMessage,
} from '@modules/messaging/infrastructure/repositories/inbound-queue.repository';

export class InMemoryInboundQueueRepository extends InboundQueueRepository {
  messages: ReceivedMessage[] = [];
  readonly deleted: string[] = [];
  failDelete = false;

  // Hands out every waiting message once, as a single receive would.
  receive(): Promise<ReceivedMessage[]> {
    const batch = this.messages;
    this.messages = [];
    return Promise.resolve(batch);
  }

  delete(receiptHandle: string): Promise<void> {
    if (this.failDelete) return Promise.reject(new Error('SQS unavailable'));
    this.deleted.push(receiptHandle);
    return Promise.resolve();
  }
}
