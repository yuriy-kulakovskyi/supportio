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

  insert(phoneNumber: PhoneNumberEntity): Promise<void> {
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
