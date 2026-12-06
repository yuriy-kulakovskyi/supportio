import { PhoneNumberEntity } from '@modules/phone_number/domain/entities/phone-number.entity';
import {
  NumberLock,
  PhoneNumberRepository,
} from '@modules/phone_number/infrastructure/repositories/phone-number.repository';

export class InMemoryPhoneNumberRepository extends PhoneNumberRepository {
  readonly rows = new Map<string, PhoneNumberEntity>();
  readonly locked = new Set<string>();

  findActiveByNumber(number: string): Promise<PhoneNumberEntity | null> {
    const active = [...this.rows.values()].find(
      (row) => row.number === number && !row.isReleased,
    );
    return Promise.resolve(active ?? null);
  }

  findActiveByBusiness(businessId: string): Promise<PhoneNumberEntity[]> {
    const active = [...this.rows.values()]
      .filter((row) => row.businessId === businessId && !row.isReleased)
      .sort((a, b) => b.rentedAt.getTime() - a.rentedAt.getTime());
    return Promise.resolve(active);
  }

  findActiveById(
    id: string,
    businessId: string,
  ): Promise<PhoneNumberEntity | null> {
    const row = this.rows.get(id);
    const active = row && row.businessId === businessId && !row.isReleased;
    return Promise.resolve(active ? row : null);
  }

  save(phoneNumber: PhoneNumberEntity): Promise<void> {
    // Like the database: a stored release date is never overwritten.
    if (this.rows.get(phoneNumber.id)?.isReleased) return Promise.resolve();
    this.rows.set(phoneNumber.id, phoneNumber);
    return Promise.resolve();
  }

  tryLockNumber(number: string): Promise<NumberLock | null> {
    if (this.locked.has(number)) return Promise.resolve(null);
    this.locked.add(number);
    return Promise.resolve({
      release: () => {
        this.locked.delete(number);
        return Promise.resolve();
      },
    });
  }
}
