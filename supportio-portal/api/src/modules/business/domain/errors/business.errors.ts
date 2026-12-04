import { DomainError, NotFoundError } from '@shared/errors/domain.error';

export class InvalidBusinessNameError extends DomainError {}

export class InvalidEmailError extends DomainError {}

export class BusinessNotFoundError extends NotFoundError {
  constructor() {
    super('Business not found; sync it first.');
  }
}
