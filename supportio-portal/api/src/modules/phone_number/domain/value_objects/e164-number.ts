import { InvalidPhoneNumberError } from '../errors/phone-number.errors';

// Twilio, Vapi and the call engine all key numbers by E.164, so it is the only
// form the portal stores.
export class E164Number {
  private readonly number: string;

  constructor(number: string) {
    const trimmed = number.trim();

    if (!/^\+[1-9]\d{7,14}$/.test(trimmed)) {
      throw new InvalidPhoneNumberError(
        'Phone number must be in E.164 format, e.g. +14155550123.',
      );
    }

    this.number = trimmed;
  }

  public equals(other: E164Number): boolean {
    return this.number === other.number;
  }

  public get value(): string {
    return this.number;
  }
}
