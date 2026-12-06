import { AvailablePhoneNumber } from '@modules/phone_number/domain/value_objects/available-phone-number';
import { NumberSearchCriteria } from '@modules/phone_number/domain/value_objects/number-search-criteria';

export abstract class TelephonyRepository {
  abstract searchAvailable(
    criteria: NumberSearchCriteria,
  ): Promise<AvailablePhoneNumber[]>;
}
