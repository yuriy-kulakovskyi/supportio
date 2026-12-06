import { DomainError } from '@shared/errors/domain.error';

import { SUPPORTED_COUNTRIES } from '../constants/phone-number.constants';

export class UnsupportedCountryError extends DomainError {
  constructor() {
    super(
      `Phone numbers are offered only in: ${SUPPORTED_COUNTRIES.join(', ')}.`,
    );
  }
}

export class InvalidNumberSearchError extends DomainError {}
