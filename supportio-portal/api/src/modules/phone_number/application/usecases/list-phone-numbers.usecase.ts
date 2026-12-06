import { Injectable } from '@nestjs/common';

import { PhoneNumberService } from '@modules/phone_number/application/services/phone-number.service';
import { PhoneNumberEntity } from '@modules/phone_number/domain/entities/phone-number.entity';

@Injectable()
export class ListPhoneNumbersUseCase {
  constructor(private readonly phoneNumbers: PhoneNumberService) {}

  execute(businessId: string): Promise<PhoneNumberEntity[]> {
    return this.phoneNumbers.findActiveByBusiness(businessId);
  }
}
