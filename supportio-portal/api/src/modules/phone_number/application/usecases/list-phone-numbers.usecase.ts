import { Injectable } from '@nestjs/common';

import { PhoneNumberService } from '@modules/phone_number/application/services/phone-number.service';
import { PhoneNumberEntity } from '@modules/phone_number/domain/entities/phone-number.entity';

export interface ListedPhoneNumber {
  phoneNumber: PhoneNumberEntity;
  // Null while the number is free for an agent.
  agentId: string | null;
}

@Injectable()
export class ListPhoneNumbersUseCase {
  constructor(private readonly phoneNumbers: PhoneNumberService) {}

  async execute(businessId: string): Promise<ListedPhoneNumber[]> {
    const phoneNumbers =
      await this.phoneNumbers.findActiveByBusiness(businessId);
    // One lookup for the whole list, not one per number.
    const agentIds = await this.phoneNumbers.findAgentIds(
      phoneNumbers.map((phoneNumber) => phoneNumber.id),
    );
    return phoneNumbers.map((phoneNumber) => ({
      phoneNumber,
      agentId: agentIds.get(phoneNumber.id) ?? null,
    }));
  }
}
