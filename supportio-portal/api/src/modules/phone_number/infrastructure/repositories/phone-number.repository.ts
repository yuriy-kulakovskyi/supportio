import { PhoneNumberEntity } from '@modules/phone_number/domain/entities/phone-number.entity';

// Held while a number is being rented, so two rents of the same number never
// buy it twice. Releasing it is the caller's job, always in a `finally`.
export interface NumberLock {
  release(): Promise<void>;
}

export abstract class PhoneNumberRepository {
  // Null when nobody holds the number right now; released numbers don't count.
  abstract findActiveByNumber(
    number: string,
  ): Promise<PhoneNumberEntity | null>;

  // The numbers the business holds now, newest rent first. Released numbers
  // are kept for billing but never listed.
  abstract findActiveByBusiness(
    businessId: string,
  ): Promise<PhoneNumberEntity[]>;

  // Scoped to the business, so another business's number is simply not
  // found and ids can't be probed. Null for a released or unknown number.
  abstract findActiveById(
    id: string,
    businessId: string,
  ): Promise<PhoneNumberEntity | null>;

  // Phone number id → id of the live agent on it, only for numbers that have
  // one. The link lives on the agent; it is read here because the agent
  // module already depends on this one and can't be asked back.
  abstract findAgentIds(phoneNumberIds: string[]): Promise<Map<string, string>>;

  abstract save(phoneNumber: PhoneNumberEntity): Promise<void>;

  // Never waits: null means another rent of the same number is in progress.
  abstract tryLockNumber(number: string): Promise<NumberLock | null>;
}
