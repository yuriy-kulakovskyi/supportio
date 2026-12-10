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
