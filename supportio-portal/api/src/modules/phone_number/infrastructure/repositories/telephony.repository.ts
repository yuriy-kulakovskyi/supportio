import { AvailablePhoneNumber } from '@modules/phone_number/domain/value_objects/available-phone-number';
import { NumberSearchCriteria } from '@modules/phone_number/domain/value_objects/number-search-criteria';

export abstract class TelephonyRepository {
  abstract searchAvailable(
    criteria: NumberSearchCriteria,
  ): Promise<AvailablePhoneNumber[]>;

  // Buys the number on the platform's account and returns its provider id.
  // Null when the number is no longer for sale (someone bought it first).
  abstract purchase(number: string): Promise<string | null>;

  // Idempotent: releasing a number that is already gone succeeds, so a
  // cleanup can be retried safely.
  abstract release(providerId: string): Promise<void>;
}
