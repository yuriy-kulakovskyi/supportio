import { Injectable } from '@nestjs/common';

import { inboundEnvelopeSchema } from '@modules/messaging/application/handlers/dto/inbound-envelope.dto';
import { InboundMessageRegistry } from '@modules/messaging/application/registries/inbound-message.registry';
import { InboxService } from '@modules/messaging/application/services/inbox.service';
import { ReceivedMessage } from '@modules/messaging/infrastructure/repositories/inbound-queue.repository';
import { TransactionService } from '@shared/transactions/transaction.service';

// What became of one message. Only "handled" and "duplicate" delete it; the
// others leave it on the queue: SQS delivers it again, and dead-letters it
// after a few tries.
export type InboundOutcome =
  | 'handled'
  | 'duplicate'
  // Not JSON, or not the Phase 3 envelope: no retry will help.
  | 'unreadable'
  // No module handles this type: no retry will help.
  | 'unknown_type'
  // The handler threw: a retry may succeed.
  | 'failed';

// What the caller may log: ids and the error's name, never the body, which
// carries transcripts and phone numbers. errorName on "handled" or
// "duplicate" means the delete failed and the message will come back.
export interface InboundResult {
  messageId: string;
  eventId: string | null;
  type: string | null;
  outcome: InboundOutcome;
  errorName: string | null;
}

// Takes one batch from the portal's inbound queue and runs each message's
// handler once. At least once in, exactly once in effect: the processed
// record is written in the handler's transaction, and the message is deleted
// only after that transaction committed.
@Injectable()
export class ConsumeInboundMessagesUseCase {
  constructor(
    private readonly inbox: InboxService,
    private readonly handlers: InboundMessageRegistry,
    private readonly transactions: TransactionService,
  ) {}

  // One after the other: a transaction is a single connection. The signal
  // only cancels the wait for messages; a batch in hand is finished.
  async execute(signal?: AbortSignal): Promise<InboundResult[]> {
    const results: InboundResult[] = [];
    for (const message of await this.inbox.receive(signal)) {
      // Taken per message, never before the receive: a long poll waits up
      // to 20 s, and every time this message writes would be that early.
      results.push(await this.consume(message, new Date()));
    }
    return results;
  }

  private async consume(
    message: ReceivedMessage,
    now: Date,
  ): Promise<InboundResult> {
    const result = (
      outcome: InboundOutcome,
      eventId: string | null = null,
      type: string | null = null,
      errorName: string | null = null,
    ): InboundResult => ({
      messageId: message.messageId,
      eventId,
      type,
      outcome,
      errorName,
    });

    const parsed = inboundEnvelopeSchema.safeParse(parseJson(message.body));
    if (!parsed.success) return result('unreadable');

    const envelope = parsed.data;
    const handler = this.handlers.handlerFor(envelope.type);
    if (!handler)
      return result('unknown_type', envelope.event_id, envelope.type);

    let fresh: boolean;
    try {
      fresh = await this.transactions.run(async () => {
        if (
          !(await this.inbox.markProcessed(
            envelope.event_id,
            envelope.type,
            now,
          ))
        ) {
          return false;
        }
        await handler(envelope);
        return true;
      });
    } catch (error) {
      return result(
        'failed',
        envelope.event_id,
        envelope.type,
        error instanceof Error ? error.name : 'unknown',
      );
    }

    // After the commit, never inside it: a delete before a failed commit
    // would lose the message, while a failed delete here only brings it back
    // as a duplicate. So it is reported, and the batch goes on.
    const outcome = fresh ? 'handled' : 'duplicate';
    try {
      await this.inbox.delete(message.receiptHandle);
    } catch (error) {
      return result(
        outcome,
        envelope.event_id,
        envelope.type,
        error instanceof Error ? error.name : 'unknown',
      );
    }
    return result(outcome, envelope.event_id, envelope.type);
  }
}

// Undefined for a body that isn't JSON, so the schema rejects it like any
// other unreadable message.
function parseJson(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
}
