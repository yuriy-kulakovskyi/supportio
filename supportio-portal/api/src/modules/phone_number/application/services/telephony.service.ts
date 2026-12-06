import { Injectable } from '@nestjs/common';

import { AvailablePhoneNumber } from '@modules/phone_number/domain/value_objects/available-phone-number';
import { NumberSearchCriteria } from '@modules/phone_number/domain/value_objects/number-search-criteria';
import { TelephonyProvider } from '@modules/phone_number/infrastructure/telephony/telephony.provider';

@Injectable()
export class TelephonyService {
  constructor(private readonly provider: TelephonyProvider) {}

  searchAvailable(
    criteria: NumberSearchCriteria,
  ): Promise<AvailablePhoneNumber[]> {
    return this.provider.searchAvailable(criteria);
  }
}
