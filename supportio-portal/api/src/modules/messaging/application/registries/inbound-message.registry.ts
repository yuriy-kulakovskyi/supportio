import { Injectable } from '@nestjs/common';

import { Envelope } from '@modules/messaging/domain/entities/outbox-message.entity';

// Handles one message from the call engine. Runs inside the consumer's
// transaction: throwing rolls the handler's changes back, and SQS delivers
// the message again later.
export type InboundMessageHandler = (envelope: Envelope) => Promise<void>;

// The message types the portal accepts from the call engine. Modules
// register their handlers at start-up, so messaging never imports them; a
// type nobody registered is left on the queue for the DLQ.
@Injectable()
export class InboundMessageRegistry {
  private readonly handlers = new Map<string, InboundMessageHandler>();

  register(type: string, handler: InboundMessageHandler): void {
    // Two handlers for one type would mean one of them silently never runs.
    if (this.handlers.has(type)) {
      throw new Error(`An inbound handler for ${type} is already registered.`);
    }
    this.handlers.set(type, handler);
  }

  handlerFor(type: string): InboundMessageHandler | undefined {
    return this.handlers.get(type);
  }
}
