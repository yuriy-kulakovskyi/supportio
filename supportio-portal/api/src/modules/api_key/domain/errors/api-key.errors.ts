import { DomainError, NotFoundError } from '@shared/errors/domain.error';

export class ApiKeyNotFoundError extends NotFoundError {
  constructor() {
    super('API key not found.');
  }
}

export class ApiKeyRevokedError extends DomainError {
  constructor() {
    super('A revoked API key cannot be rotated.');
  }
}

// One error for a missing, unknown or revoked key, so a caller can't tell
// which of them it hit.
export class InvalidApiKeyError extends DomainError {
  constructor() {
    super('API key is invalid.');
  }
}

export class ApiKeyScopeMissingError extends DomainError {
  constructor() {
    super('API key is not allowed to do this.');
  }
}
