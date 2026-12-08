import { CallerProfileDeletedError } from '@modules/caller_profile/domain/errors/caller-profile.errors';
import { NewCallerProfile } from '@modules/caller_profile/domain/interfaces/caller-profile.interface';
import { CallerName } from '@modules/caller_profile/domain/value_objects/caller-name';
import { E164Number } from '@modules/phone_number/domain/value_objects/e164-number';

// Blank means "no name", so a call that didn't learn one never wipes it.
const toName = (name: string | null): CallerName | null =>
  name?.trim() ? new CallerName(name) : null;

// What a business knows about one number that calls it, built up call by call.
export class CallerProfileEntity {
  constructor(
    public readonly id: string,
    public readonly businessId: string,
    private phoneNumber: E164Number,
    private name: CallerName | null,
    private calls: number,
    private lastCallDate: Date | null,
    public readonly createdAt: Date,
    private updateDate: Date,
    private deletionDate: Date | null,
  ) {}

  public static create(data: NewCallerProfile, now: Date): CallerProfileEntity {
    return new CallerProfileEntity(
      data.id,
      data.businessId,
      new E164Number(data.phoneNumber),
      toName(data.name),
      1,
      data.calledAt,
      now,
      now,
      null,
    );
  }

  public getPhoneNumber(): string {
    return this.phoneNumber.value;
  }

  public getName(): string | null {
    return this.name?.value ?? null;
  }

  public get callsCount(): number {
    return this.calls;
  }

  public get lastCallAt(): Date | null {
    return this.lastCallDate;
  }

  public get updatedAt(): Date {
    return this.updateDate;
  }

  public get deletedAt(): Date | null {
    return this.deletionDate;
  }

  public get isDeleted(): boolean {
    return this.deletionDate !== null;
  }

  // Calls can arrive out of order, so an older one is counted but never
  // moves lastCallAt back; a name is only replaced by one that was heard.
  public recordCall(calledAt: Date, name: string | null, now: Date): void {
    this.assertLive();
    this.calls += 1;
    if (!this.lastCallDate || calledAt > this.lastCallDate) {
      this.lastCallDate = calledAt;
    }
    this.name = toName(name) ?? this.name;
    this.updateDate = now;
  }

  // The business may correct or clear the name.
  public updateName(newName: string | null, now: Date): void {
    this.assertLive();
    this.name = toName(newName);
    this.updateDate = now;
  }

  // Soft: the row stays (calls still point at the number), but the profile
  // is no longer found. updatedAt moves, as on every change.
  public delete(now: Date): void {
    this.assertLive();
    this.deletionDate = now;
    this.updateDate = now;
  }

  private assertLive(): void {
    if (this.isDeleted) throw new CallerProfileDeletedError();
  }
}
