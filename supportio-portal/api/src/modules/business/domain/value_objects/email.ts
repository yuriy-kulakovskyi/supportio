import { InvalidEmailError } from '../errors/business.errors';

// Matches the email column width; longer values would only fail at the database.
const MAX_EMAIL_LENGTH = 254;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class Email {
  private readonly email: string;

  constructor(email: string) {
    // Lowercased so the unique constraint treats Foo@Bar.com and foo@bar.com as one account.
    const normalized = email.trim().toLowerCase();

    if (
      normalized.length > MAX_EMAIL_LENGTH ||
      !EMAIL_PATTERN.test(normalized)
    ) {
      throw new InvalidEmailError('Invalid email address.');
    }

    this.email = normalized;
  }

  public equals(other: Email): boolean {
    return this.email === other.email;
  }

  public get value(): string {
    return this.email;
  }
}
