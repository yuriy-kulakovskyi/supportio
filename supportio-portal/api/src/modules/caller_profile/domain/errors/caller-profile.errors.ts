import { DomainError, NotFoundError } from '@shared/errors/domain.error';

export class InvalidCallerNameError extends DomainError {}

export class InvalidCursorError extends DomainError {
  constructor() {
    super('Invalid cursor: use the nextCursor of the previous page.');
  }
}

export class CallerProfileNotFoundError extends NotFoundError {
  constructor() {
    super('Caller profile not found.');
  }
}

// A deleted profile is kept only so past calls can still show it; the
// caller's next call starts a new one instead of reviving it.
export class CallerProfileDeletedError extends DomainError {
  constructor() {
    super('Caller profile is deleted.');
  }
}
