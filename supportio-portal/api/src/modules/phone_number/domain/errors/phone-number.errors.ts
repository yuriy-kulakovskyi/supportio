import {
  ConflictError,
  DomainError,
  NotFoundError,
} from '@shared/errors/domain.error';

import { SUPPORTED_COUNTRIES } from '../constants/phone-number.constants';

export class UnsupportedCountryError extends DomainError {
  constructor() {
    super(
      `Phone numbers are offered only in: ${SUPPORTED_COUNTRIES.join(', ')}.`,
    );
  }
}

export class InvalidNumberSearchError extends DomainError {}

export class InvalidPhoneNumberError extends DomainError {}

export class PhoneNumberAlreadyReleasedError extends DomainError {
  constructor() {
    super('Phone number is already released.');
  }
}

// Covers every way a number can be taken: rented here, being rented right
// now, or bought by someone outside the platform.
export class PhoneNumberUnavailableError extends ConflictError {
  constructor() {
    super('Phone number is not available.');
  }
}

export class PhoneNumberNotFoundError extends NotFoundError {
  constructor() {
    super('Phone number not found.');
  }
}
