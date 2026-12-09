import {
  DeleteMessageCommand,
  ReceiveMessageCommand,
  SQSClient,
} from '@aws-sdk/client-sqs';

import { SqsInboundQueueRepository } from '@modules/messaging/infrastructure/sqs/sqs-inbound-queue.repository';

const QUEUE_URL =
  'https://sqs.eu-central-1.amazonaws.com/123/supportio-portal-inbound';

describe('SqsInboundQueueRepository', () => {
  let send: jest.Mock;
  let queue: SqsInboundQueueRepository;

  beforeEach(() => {
    send = jest.fn();
    queue = new SqsInboundQueueRepository(
      { send } as unknown as SQSClient,
      QUEUE_URL,
    );
  });

  it('long-polls for a full batch and maps what it gets', async () => {
    send.mockResolvedValue({
      Messages: [{ MessageId: 'm-1', Body: '{"a":1}', ReceiptHandle: 'r-1' }],
    });
    const signal = new AbortController().signal;

    const messages = await queue.receive(signal);

    const [command, options] = send.mock.calls[0] as [
      ReceiveMessageCommand,
      { abortSignal: AbortSignal },
    ];
    expect(command).toBeInstanceOf(ReceiveMessageCommand);
    expect(command.input).toEqual({
      QueueUrl: QUEUE_URL,
      MaxNumberOfMessages: 10,
      WaitTimeSeconds: 20,
    });
    expect(options.abortSignal).toBe(signal);
    expect(messages).toEqual([
      { messageId: 'm-1', body: '{"a":1}', receiptHandle: 'r-1' },
    ]);
  });

  it('returns no messages when the wait ends empty', async () => {
    send.mockResolvedValue({});

    await expect(queue.receive()).resolves.toEqual([]);
  });

  it('deletes by receipt handle', async () => {
    send.mockResolvedValue({});

    await queue.delete('r-1');

    const [command] = send.mock.calls[0] as [DeleteMessageCommand];
    expect(command).toBeInstanceOf(DeleteMessageCommand);
    expect(command.input).toEqual({
      QueueUrl: QUEUE_URL,
      ReceiptHandle: 'r-1',
    });
  });
});
