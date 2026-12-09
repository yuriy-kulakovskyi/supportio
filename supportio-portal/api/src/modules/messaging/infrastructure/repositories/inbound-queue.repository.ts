// One message as the queue delivered it. The body is unparsed: reading it is
// the consumer's job, and a body that can't be read still has to be reported.
export interface ReceivedMessage {
  messageId: string;
  body: string;
  receiptHandle: string;
}

// The portal's inbound queue (SQS), which the call engine sends to. A message
// that isn't deleted is delivered again later, and dead-lettered after a few
// tries.
export abstract class InboundQueueRepository {
  // Waits for messages and returns a batch; empty when none came. The
  // signal cancels the wait (it rejects), so shutdown needn't sit it out.
  abstract receive(signal?: AbortSignal): Promise<ReceivedMessage[]>;
  abstract delete(receiptHandle: string): Promise<void>;
}
