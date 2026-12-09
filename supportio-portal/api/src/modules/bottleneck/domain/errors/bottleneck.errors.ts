import { DomainError, NotFoundError } from '@shared/errors/domain.error';

export class BottleneckNotFoundError extends NotFoundError {
  constructor() {
    super('Resolved case not found.');
  }
}

export class InvalidBottleneckCursorError extends DomainError {
  constructor() {
    super('Invalid cursor: use the nextCursor of the previous page.');
  }
}
