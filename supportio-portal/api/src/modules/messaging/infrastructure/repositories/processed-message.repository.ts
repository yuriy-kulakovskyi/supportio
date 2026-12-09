// The messages from the call engine that already took effect, so a message
// SQS delivers twice runs once.
export abstract class ProcessedMessageRepository {
  // Records the message as processed in the current transaction. False when
  // it already was. A second consumer with the same message waits for the
  // first one's transaction, then gets false (or true, if it rolled back).
  abstract markProcessed(
    eventId: string,
    type: string,
    now: Date,
  ): Promise<boolean>;
}
