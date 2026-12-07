import { SendMessageCommand, SQSClient } from '@aws-sdk/client-sqs';

import { Envelope } from '@modules/messaging/domain/entities/outbox-message.entity';
import { SqsQueueRepository } from '@modules/messaging/infrastructure/sqs/sqs-queue.repository';

const QUEUE_URL =
  'https://sqs.eu-central-1.amazonaws.com/123/supportio-engine-inbound';

const envelope: Envelope = {
  event_id: '6f1c1b52-2f6e-4b8a-9b55-6b0f1d3c9a10',
  type: 'agent.upserted',
  version: 1,
  occurred_at: '2026-12-07T10:00:00.000Z',
  payload: { external_id: 'agent_1' },
};

describe('SqsQueueRepository', () => {
  let send: jest.Mock;
  let queue: SqsQueueRepository;

  beforeEach(() => {
    send = jest.fn().mockResolvedValue({ MessageId: 'm-1' });
    queue = new SqsQueueRepository({ send } as unknown as SQSClient, QUEUE_URL);
  });

  it('sends the envelope as the body, with event_id and type as attributes', async () => {
    await queue.send(envelope);

    const [command] = send.mock.calls[0] as [SendMessageCommand];
    expect(command).toBeInstanceOf(SendMessageCommand);
    expect(command.input).toEqual({
      QueueUrl: QUEUE_URL,
      MessageBody: JSON.stringify(envelope),
      MessageAttributes: {
        event_id: { DataType: 'String', StringValue: envelope.event_id },
        type: { DataType: 'String', StringValue: 'agent.upserted' },
      },
    });
  });

  it('throws when SQS does not accept the message, so the relay retries', async () => {
    send.mockRejectedValue(new Error('AccessDenied'));

    await expect(queue.send(envelope)).rejects.toThrow('AccessDenied');
  });
});
