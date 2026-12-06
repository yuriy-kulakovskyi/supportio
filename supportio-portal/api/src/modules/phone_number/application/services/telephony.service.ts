import { Injectable } from '@nestjs/common';

import { AvailablePhoneNumber } from '@modules/phone_number/domain/value_objects/available-phone-number';
import { NumberSearchCriteria } from '@modules/phone_number/domain/value_objects/number-search-criteria';
import { TelephonyRepository } from '@modules/phone_number/infrastructure/repositories/telephony.repository';

@Injectable()
export class TelephonyService {
  constructor(private readonly telephonyRepository: TelephonyRepository) {}

  searchAvailable(
    criteria: NumberSearchCriteria,
  ): Promise<AvailablePhoneNumber[]> {
    return this.telephonyRepository.searchAvailable(criteria);
  }

  purchase(number: string): Promise<string | null> {
    return this.telephonyRepository.purchase(number);
  }

  release(providerId: string): Promise<void> {
    return this.telephonyRepository.release(providerId);
  }
}
