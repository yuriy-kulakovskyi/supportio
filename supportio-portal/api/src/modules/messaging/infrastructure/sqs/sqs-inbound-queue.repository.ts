import {
  DeleteMessageCommand,
  ReceiveMessageCommand,
  SQSClient,
} from '@aws-sdk/client-sqs';

import {
  INBOUND_BATCH_SIZE,
  INBOUND_WAIT_SECONDS,
} from '@modules/messaging/domain/constants/messaging.constants';
import {
  InboundQueueRepository,
  ReceivedMessage,
} from '@modules/messaging/infrastructure/repositories/inbound-queue.repository';

// The portal's inbound queue, which the call engine sends to. A message is
// hidden for the queue's visibility timeout once received, and comes back
// unless it is deleted.
export class SqsInboundQueueRepository extends InboundQueueRepository {
  constructor(
    private readonly sqs: SQSClient,
    private readonly queueUrl: string,
  ) {
    super();
  }

  async receive(signal?: AbortSignal): Promise<ReceivedMessage[]> {
    const { Messages } = await this.sqs.send(
      new ReceiveMessageCommand({
        QueueUrl: this.queueUrl,
        MaxNumberOfMessages: INBOUND_BATCH_SIZE,
        WaitTimeSeconds: INBOUND_WAIT_SECONDS,
      }),
      { abortSignal: signal },
    );
    // SQS always sets these on a received message; the SDK types them as
    // optional.
    return (Messages ?? []).map((message) => ({
      messageId: message.MessageId ?? '',
      body: message.Body ?? '',
      receiptHandle: message.ReceiptHandle ?? '',
    }));
  }

  async delete(receiptHandle: string): Promise<void> {
    await this.sqs.send(
      new DeleteMessageCommand({
        QueueUrl: this.queueUrl,
        ReceiptHandle: receiptHandle,
      }),
    );
  }
}
