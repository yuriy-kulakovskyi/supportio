import { DomainError, NotFoundError } from '@shared/errors/domain.error';

export class InvalidComponentLabelError extends DomainError {
  constructor(maxLength: number) {
    super(`Label must be between 1 and ${maxLength} characters.`);
  }
}

export class InvalidComponentPublicIdError extends DomainError {
  constructor() {
    super('Component id is malformed.');
  }
}

export class SharedComponentNotFoundError extends NotFoundError {
  constructor() {
    super('Component not found.');
  }
}

export class SharedComponentRevokedError extends DomainError {
  constructor() {
    super('Component is revoked.');
  }
}
