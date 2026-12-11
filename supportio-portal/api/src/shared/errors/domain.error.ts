// Base for rule violations raised by the domain, so the HTTP layer can tell
// bad input (400) apart from unexpected failures (500) without knowing each error.
export abstract class DomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

// A domain error for a missing resource, surfaced as 404 instead of 400.
export abstract class NotFoundError extends DomainError {}

// A domain error for a request that clashes with the current state (e.g. a
// resource someone else already holds), surfaced as 409.
export abstract class ConflictError extends DomainError {}

// A domain error for a caller who is not (or no longer) signed in, surfaced as
// 401 so the client knows to log in again.
export abstract class UnauthenticatedError extends DomainError {}

// A domain error for a caller who is known but not allowed to do this, e.g. a
// key used from a website it was not issued for, surfaced as 403.
export abstract class ForbiddenError extends DomainError {}
