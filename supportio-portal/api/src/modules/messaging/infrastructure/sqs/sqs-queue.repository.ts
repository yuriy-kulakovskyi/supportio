import { SendMessageCommand, SQSClient } from '@aws-sdk/client-sqs';

import { Envelope } from '@modules/messaging/domain/entities/outbox-message.entity';
import { QueueRepository } from '@modules/messaging/infrastructure/repositories/queue.repository';

// The call engine's inbound queue. A send that SQS does not accept throws,
// and the relay retries it.
export class SqsQueueRepository extends QueueRepository {
  constructor(
    private readonly sqs: SQSClient,
    private readonly queueUrl: string,
  ) {
    super();
  }

  async send(envelope: Envelope): Promise<void> {
    await this.sqs.send(
      new SendMessageCommand({
        QueueUrl: this.queueUrl,
        MessageBody: JSON.stringify(envelope),
        // Also outside the body, so the engine (and the AWS console) can
        // tell messages apart without parsing them.
        MessageAttributes: {
          event_id: { DataType: 'String', StringValue: envelope.event_id },
          type: { DataType: 'String', StringValue: envelope.type },
        },
      }),
    );
  }
}
