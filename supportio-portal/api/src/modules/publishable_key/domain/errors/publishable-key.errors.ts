import {
  DomainError,
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
} from '@shared/errors/domain.error';

export class InvalidAllowedOriginError extends DomainError {
  constructor(origin: string) {
    super(
      `"${origin}" is not a website origin: use https://example.com, with no path or wildcard.`,
    );
  }
}

export class InvalidAllowedOriginsError extends DomainError {
  constructor(max: number) {
    super(`A publishable key needs between 1 and ${max} allowed origins.`);
  }
}

export class PublishableKeyNotFoundError extends NotFoundError {
  constructor() {
    super('Publishable key not found.');
  }
}

export class PublishableKeyRevokedError extends DomainError {
  constructor() {
    super('A revoked publishable key cannot be changed.');
  }
}

// Missing, malformed, unknown or revoked: one answer, so a caller can't tell
// which, and keys can't be probed.
export class InvalidPublishableKeyError extends UnauthenticatedError {
  constructor() {
    super('Publishable key is missing or invalid.');
  }
}

export class OriginNotAllowedError extends ForbiddenError {
  constructor() {
    super("This website is not one of the publishable key's allowed origins.");
  }
}
