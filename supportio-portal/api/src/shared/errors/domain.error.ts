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
