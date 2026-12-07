import { Injectable } from '@nestjs/common';

import { PhoneNumberEntity } from '@modules/phone_number/domain/entities/phone-number.entity';
import {
  NumberLock,
  PhoneNumberRepository,
} from '@modules/phone_number/infrastructure/repositories/phone-number.repository';

@Injectable()
export class PhoneNumberService {
  constructor(private readonly phoneNumbers: PhoneNumberRepository) {}

  tryLock(number: string): Promise<NumberLock | null> {
    return this.phoneNumbers.tryLockNumber(number);
  }

  findActiveByNumber(number: string): Promise<PhoneNumberEntity | null> {
    return this.phoneNumbers.findActiveByNumber(number);
  }

  findActiveByBusiness(businessId: string): Promise<PhoneNumberEntity[]> {
    return this.phoneNumbers.findActiveByBusiness(businessId);
  }

  findActiveById(
    id: string,
    businessId: string,
  ): Promise<PhoneNumberEntity | null> {
    return this.phoneNumbers.findActiveById(id, businessId);
  }

  findAgentIds(phoneNumberIds: string[]): Promise<Map<string, string>> {
    return this.phoneNumbers.findAgentIds(phoneNumberIds);
  }

  save(phoneNumber: PhoneNumberEntity): Promise<void> {
    return this.phoneNumbers.save(phoneNumber);
  }
}
