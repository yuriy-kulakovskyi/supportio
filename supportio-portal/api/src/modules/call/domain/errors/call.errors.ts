import { DomainError, NotFoundError } from '@shared/errors/domain.error';

// Every call is taken by one of the business's agents, so a call naming
// another agent is a broken message, not one to store.
export class CallAgentNotFoundError extends DomainError {
  constructor() {
    super("The call's agent is not one of the business's agents.");
  }
}

export class CallNotFoundError extends NotFoundError {
  constructor() {
    super('Call not found.');
  }
}

export class InvalidCallCursorError extends DomainError {
  constructor() {
    super('Invalid cursor: use the nextCursor of the previous page.');
  }
}
