import { Injectable } from '@nestjs/common';

import { TelephonyService } from '@modules/phone_number/application/services/telephony.service';
import { AvailablePhoneNumber } from '@modules/phone_number/domain/value_objects/available-phone-number';
import {
  NumberSearchCriteria,
  NumberSearchInput,
} from '@modules/phone_number/domain/value_objects/number-search-criteria';

@Injectable()
export class SearchAvailableNumbersUseCase {
  constructor(private readonly telephonyService: TelephonyService) {}

  async execute(input: NumberSearchInput): Promise<AvailablePhoneNumber[]> {
    const criteria = new NumberSearchCriteria(input);
    return this.telephonyService.searchAvailable(criteria);
  }
}
