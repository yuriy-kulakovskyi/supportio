import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import { BusinessService } from '@modules/business/application/services/business.service';
import { BusinessNotFoundError } from '@modules/business/domain/errors/business.errors';
import { PhoneNumberService } from '@modules/phone_number/application/services/phone-number.service';
import { TelephonyService } from '@modules/phone_number/application/services/telephony.service';
import { VoiceService } from '@modules/phone_number/application/services/voice.service';
import { PhoneNumberEntity } from '@modules/phone_number/domain/entities/phone-number.entity';
import { PhoneNumberUnavailableError } from '@modules/phone_number/domain/errors/phone-number.errors';
import { E164Number } from '@modules/phone_number/domain/value_objects/e164-number';

export interface RentPhoneNumberCommand {
  businessId: string;
  number: string;
}

// Buys the number on Twilio, imports it into Vapi and stores it. Every step
// costs the platform money, so a failure undoes the steps before it and the
// platform never pays for a number nobody holds.
@Injectable()
export class RentPhoneNumberUseCase {
  constructor(
    private readonly businesses: BusinessService,
    private readonly phoneNumbers: PhoneNumberService,
    private readonly telephony: TelephonyService,
    private readonly voice: VoiceService,
  ) {}

  async execute(command: RentPhoneNumberCommand): Promise<PhoneNumberEntity> {
    // Checked before anything is bought: storing the number needs the business.
    const business = await this.businesses.findById(command.businessId);
    if (!business) throw new BusinessNotFoundError();

    const number = new E164Number(command.number).value;

    // Held to the end, so two rents of one number never both reach Twilio.
    const lock = await this.phoneNumbers.tryLock(number);
    if (!lock) throw new PhoneNumberUnavailableError();

    try {
      if (await this.phoneNumbers.findActiveByNumber(number)) {
        throw new PhoneNumberUnavailableError();
      }

      const twilioSid = await this.telephony.purchase(number);
      if (twilioSid === null) throw new PhoneNumberUnavailableError();

      return await this.registerBought(business.id, number, twilioSid);
    } finally {
      await lock.release();
    }
  }

  private async registerBought(
    businessId: string,
    number: string,
    twilioSid: string,
  ): Promise<PhoneNumberEntity> {
    let vapiPhoneNumberId: string;
    try {
      vapiPhoneNumberId = await this.voice.importNumber(number);
    } catch (error) {
      await undo(() => this.telephony.release(twilioSid));
      throw error;
    }

    const phoneNumber = PhoneNumberEntity.create(
      { id: randomUUID(), businessId, number, twilioSid, vapiPhoneNumberId },
      new Date(),
    );

    try {
      await this.phoneNumbers.save(phoneNumber);
    } catch (error) {
      await undo(() => this.voice.removeNumber(vapiPhoneNumberId));
      await undo(() => this.telephony.release(twilioSid));
      throw error;
    }

    return phoneNumber;
  }
}

// The client needs the error that stopped the rent, not a cleanup's. A failed
// cleanup is already logged with the number's id by its repository.
async function undo(step: () => Promise<void>): Promise<void> {
  try {
    await step();
  } catch {
    // Logged by the repository for manual cleanup.
  }
}
