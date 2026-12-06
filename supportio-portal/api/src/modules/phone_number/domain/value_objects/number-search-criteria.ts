import {
  AREA_CODE_COUNTRIES,
  DEFAULT_SEARCH_LIMIT,
  MAX_SEARCH_LIMIT,
  SUPPORTED_COUNTRIES,
  SupportedCountry,
} from '../constants/phone-number.constants';
import {
  InvalidNumberSearchError,
  UnsupportedCountryError,
} from '../errors/phone-number.errors';

export interface NumberSearchInput {
  country: string;
  areaCode?: string;
  contains?: string;
  limit?: number;
}

// Validated here rather than left to Twilio, so a bad filter answers 400
// instead of surfacing as an upstream failure.
export class NumberSearchCriteria {
  readonly country: SupportedCountry;
  readonly areaCode: string | null;
  readonly contains: string | null;
  readonly limit: number;

  constructor(input: NumberSearchInput) {
    const country = input.country.trim().toUpperCase();
    if (!isSupportedCountry(country)) throw new UnsupportedCountryError();

    const areaCode = input.areaCode?.trim() || null;
    if (areaCode !== null && !AREA_CODE_COUNTRIES.includes(country)) {
      throw new InvalidNumberSearchError(
        'Area code search is available only in the US and Canada.',
      );
    }
    if (areaCode !== null && !/^\d{3}$/.test(areaCode)) {
      throw new InvalidNumberSearchError('Area code must be 3 digits.');
    }

    // Twilio's pattern: digits, letters mapped to keypad digits, `*` as a wildcard.
    const contains = input.contains?.trim() || null;
    if (contains !== null && !/^[0-9A-Za-z*]{2,16}$/.test(contains)) {
      throw new InvalidNumberSearchError(
        'Search pattern must be 2 to 16 digits, letters or *.',
      );
    }

    const limit = input.limit ?? DEFAULT_SEARCH_LIMIT;
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_SEARCH_LIMIT) {
      throw new InvalidNumberSearchError(
        `Limit must be between 1 and ${MAX_SEARCH_LIMIT}.`,
      );
    }

    this.country = country;
    this.areaCode = areaCode;
    this.contains = contains;
    this.limit = limit;
  }
}

function isSupportedCountry(country: string): country is SupportedCountry {
  return (SUPPORTED_COUNTRIES as readonly string[]).includes(country);
}
