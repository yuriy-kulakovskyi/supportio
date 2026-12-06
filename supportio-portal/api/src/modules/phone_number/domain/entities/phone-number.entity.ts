import { PhoneNumberAlreadyReleasedError } from '@modules/phone_number/domain/errors/phone-number.errors';
import { E164Number } from '@modules/phone_number/domain/value_objects/e164-number';

export interface NewPhoneNumber {
  id: string;
  businessId: string;
  number: string;
  twilioSid: string;
  vapiPhoneNumberId: string;
}

// A number the platform bought on Twilio and rented to one business.
// Released numbers are kept, not deleted: billing charges for every number
// held during a month, including ones released mid-month.
export class PhoneNumberEntity {
  constructor(
    public readonly id: string,
    public readonly businessId: string,
    private readonly phoneNumber: E164Number,
    public readonly twilioSid: string,
    public readonly vapiPhoneNumberId: string,
    public readonly rentedAt: Date,
    public readonly createdAt: Date,
    private releaseDate: Date | null,
  ) {}

  public static create(data: NewPhoneNumber, now: Date): PhoneNumberEntity {
    return new PhoneNumberEntity(
      data.id,
      data.businessId,
      new E164Number(data.number),
      data.twilioSid,
      data.vapiPhoneNumberId,
      now,
      now,
      null,
    );
  }

  public get number(): string {
    return this.phoneNumber.value;
  }

  public get releasedAt(): Date | null {
    return this.releaseDate;
  }

  public get isReleased(): boolean {
    return this.releaseDate !== null;
  }

  // Once: a second release would overwrite the date billing charges up to.
  public release(at: Date): void {
    if (this.releaseDate !== null) throw new PhoneNumberAlreadyReleasedError();
    this.releaseDate = at;
  }
}
