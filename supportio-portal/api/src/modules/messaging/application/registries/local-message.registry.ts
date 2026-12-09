import { Injectable } from '@nestjs/common';

import { Envelope } from '@modules/messaging/domain/entities/outbox-message.entity';

// Runs a local message. Throwing leaves it for a later attempt.
export type LocalMessageHandler = (envelope: Envelope) => Promise<void>;

// Message types the portal handles itself, after a delay or once something
// else has happened, instead of sending them to the call engine. Modules
// register their handlers at start-up, so messaging never imports them.
@Injectable()
export class LocalMessageRegistry {
  private readonly handlers = new Map<string, LocalMessageHandler>();

  register(type: string, handler: LocalMessageHandler): void {
    if (this.handlers.has(type)) {
      throw new Error(`A local handler for ${type} is already registered.`);
    }
    this.handlers.set(type, handler);
  }

  handlerFor(type: string): LocalMessageHandler | undefined {
    return this.handlers.get(type);
  }
}
