import { CallerProfileEntity } from '@modules/caller_profile/domain/entities/caller-profile.entity';
import { CallerProfileRepository } from '@modules/caller_profile/infrastructure/repositories/caller-profile.repository';

const byNewestCall = (a: CallerProfileEntity, b: CallerProfileEntity) =>
  (b.lastCallAt?.getTime() ?? 0) - (a.lastCallAt?.getTime() ?? 0) ||
  b.id.localeCompare(a.id);

export class InMemoryCallerProfileRepository extends CallerProfileRepository {
  readonly rows = new Map<string, CallerProfileEntity>();

  findById(id: string, businessId: string) {
    const row = this.rows.get(id);
    const live = row && row.businessId === businessId && !row.isDeleted;
    return Promise.resolve(live ? row : null);
  }

  findByBusiness(businessId: string) {
    const live = [...this.rows.values()]
      .filter((row) => row.businessId === businessId && !row.isDeleted)
      .sort(byNewestCall);
    return Promise.resolve(live);
  }

  // No lock to take: the fake runs one call at a time.
  findLiveByNumber(phoneNumber: string, businessId: string) {
    const row = [...this.rows.values()].find(
      (r) =>
        r.businessId === businessId &&
        r.getPhoneNumber() === phoneNumber &&
        !r.isDeleted,
    );
    return Promise.resolve(row ?? null);
  }

  // Like the partial unique index: one live profile per business and number.
  save(profile: CallerProfileEntity): Promise<void> {
    const taken =
      !profile.isDeleted &&
      [...this.rows.values()].some(
        (row) =>
          row.id !== profile.id &&
          row.businessId === profile.businessId &&
          row.getPhoneNumber() === profile.getPhoneNumber() &&
          !row.isDeleted,
      );
    if (taken) {
      return Promise.reject(
        new Error('duplicate key value violates unique constraint'),
      );
    }
    this.rows.set(profile.id, profile);
    return Promise.resolve();
  }
}
