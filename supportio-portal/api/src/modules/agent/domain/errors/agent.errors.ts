import {
  ConflictError,
  DomainError,
  NotFoundError,
} from '@shared/errors/domain.error';
import { UpstreamUnavailableError } from '@shared/errors/upstream.error';

export class InvalidAgentPersonaError extends DomainError {}

export class InvalidCallSettingsError extends DomainError {}

export class AgentNotFoundError extends NotFoundError {
  constructor() {
    super('Agent not found.');
  }
}

// The change is stored, but Vapi did not take it, so calls still get the
// previous version (or no agent). Answers 502; the sync can be retried.
export class AgentNotLiveError extends UpstreamUnavailableError {
  constructor() {
    super(
      'Agent saved, but not yet live: the voice platform failed. Retry the sync.',
    );
  }
}

// There is no assistant to give a new secret to until the first sync.
export class AgentNotSyncedError extends ConflictError {
  constructor() {
    super('Agent is not live yet: sync it first.');
  }
}

export class AgentAlreadyDeletedError extends DomainError {
  constructor() {
    super('Agent is already deleted.');
  }
}

// One agent per number: move or delete the agent that has it first.
export class PhoneNumberTakenError extends ConflictError {
  constructor() {
    super('Phone number already has an agent.');
  }
}
