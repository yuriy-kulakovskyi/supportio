// Base for rule violations raised by the domain, so the HTTP layer can tell
// bad input (400) apart from unexpected failures (500) without knowing each error.
export abstract class DomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}
