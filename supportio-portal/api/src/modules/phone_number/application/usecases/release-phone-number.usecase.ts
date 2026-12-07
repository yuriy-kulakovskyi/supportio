import { Injectable } from '@nestjs/common';

import { PhoneNumberService } from '@modules/phone_number/application/services/phone-number.service';
import { TelephonyService } from '@modules/phone_number/application/services/telephony.service';
import { VoiceService } from '@modules/phone_number/application/services/voice.service';
import {
  PhoneNumberBusyError,
  PhoneNumberHasAgentError,
  PhoneNumberNotFoundError,
} from '@modules/phone_number/domain/errors/phone-number.errors';
import { PhoneNumberEntity } from '@modules/phone_number/domain/entities/phone-number.entity';

export interface ReleasePhoneNumberCommand {
  businessId: string;
  phoneNumberId: string;
}

// Gives the number back immediately, so a business can move its agent to a
// new number without paying for two. The row is kept for billing.
@Injectable()
export class ReleasePhoneNumberUseCase {
  constructor(
    private readonly phoneNumbers: PhoneNumberService,
    private readonly telephony: TelephonyService,
    private readonly voice: VoiceService,
  ) {}

  async execute(
    command: ReleasePhoneNumberCommand,
  ): Promise<PhoneNumberEntity> {
    const phoneNumber = await this.phoneNumbers.findActiveById(
      command.phoneNumberId,
      command.businessId,
    );
    if (!phoneNumber) throw new PhoneNumberNotFoundError();

    // Held to the end, so no agent can be placed on the number between the
    // check below and the release.
    const lock = await this.phoneNumbers.tryLock(phoneNumber.number);
    if (!lock) throw new PhoneNumberBusyError();

    try {
      // Looked up again under the lock: another release may have finished
      // while this one was finding the number.
      if (
        !(await this.phoneNumbers.findActiveById(
          phoneNumber.id,
          command.businessId,
        ))
      ) {
        throw new PhoneNumberNotFoundError();
      }

      // Checked before Vapi and Twilio, so a refused release changes nothing.
      const agentIds = await this.phoneNumbers.findAgentIds([phoneNumber.id]);
      if (agentIds.has(phoneNumber.id)) throw new PhoneNumberHasAgentError();

      // Marked released only after Twilio confirms, so the platform never
      // loses track of a number it still pays for. Both steps succeed for a
      // number that is already gone, so a failed release is safe to retry.
      await this.voice.removeNumber(phoneNumber.vapiPhoneNumberId);
      await this.telephony.release(phoneNumber.twilioSid);

      phoneNumber.release(new Date());
      await this.phoneNumbers.save(phoneNumber);
      return phoneNumber;
    } finally {
      await lock.release();
    }
  }
}
