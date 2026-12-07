import {
  ConflictError,
  DomainError,
  NotFoundError,
} from '@shared/errors/domain.error';

export class InvalidAgentPersonaError extends DomainError {}

export class InvalidCallSettingsError extends DomainError {}

export class AgentNotFoundError extends NotFoundError {
  constructor() {
    super('Agent not found.');
  }
}

// One agent per number: move or delete the agent that has it first.
export class PhoneNumberTakenError extends ConflictError {
  constructor() {
    super('Phone number already has an agent.');
  }
}
