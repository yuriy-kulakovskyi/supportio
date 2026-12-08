import { CallerName } from '@modules/caller_profile/domain/value_objects/caller-name';

export class CallerProfileEntity {
  constructor(
    public readonly id: string,
    public readonly businessId: string,
    private phoneNumber: string,
    private name: CallerName | null,
    public callsCount: number,
    public lastCallAt: Date | null,
    public readonly createdAt: Date,
    private updateDate: Date,
    private deletionDate: Date | null,
  ) {}

  public getPhoneNumber(): string {
    return this.phoneNumber;
  }

  public getName(): string | null {
    return this.name?.value || null;
  }

  // Soft: the row stays (calls still point at the number), but the profile
  // is no longer found. updatedAt moves, as on every change.
  public delete(now: Date): void {
    this.deletionDate = now;
    this.updateDate = now;
  }

  public get updatedAt(): Date {
    return this.updateDate;
  }

  public get deletedAt(): Date | null {
    return this.deletionDate;
  }

  public updateName(newName: string | null, now: Date): void {
    this.name = newName ? new CallerName(newName) : null;
    this.updateDate = now;
  }
}
