import { AvailablePhoneNumber } from '@modules/phone_number/domain/value_objects/available-phone-number';
import { NumberSearchCriteria } from '@modules/phone_number/domain/value_objects/number-search-criteria';
import { TelephonyProvider } from '@modules/phone_number/infrastructure/telephony/telephony.provider';

export class FakeTelephonyProvider extends TelephonyProvider {
  available: AvailablePhoneNumber[] = [];
  readonly searches: NumberSearchCriteria[] = [];

  searchAvailable(
    criteria: NumberSearchCriteria,
  ): Promise<AvailablePhoneNumber[]> {
    this.searches.push(criteria);
    return Promise.resolve(
      this.available
        .filter((n) => n.country === criteria.country)
        .slice(0, criteria.limit),
    );
  }
}
