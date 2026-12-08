import { CallerProfileEntity } from '@modules/caller_profile/domain/entities/caller-profile.entity';
import { CallerProfilePageQuery } from '@modules/caller_profile/domain/interfaces/caller-profile.interface';
import { CallerProfileRepository } from '@modules/caller_profile/infrastructure/repositories/caller-profile.repository';

// Same order as Postgres: UUIDs compare like their lowercase hex.
const byNewestCall = (a: CallerProfileEntity, b: CallerProfileEntity) =>
  b.lastCallAt.getTime() - a.lastCallAt.getTime() ||
  (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);

export class InMemoryCallerProfileRepository extends CallerProfileRepository {
  readonly rows = new Map<string, CallerProfileEntity>();

  findById(id: string, businessId: string) {
    const row = this.rows.get(id);
    const live = row && row.businessId === businessId && !row.isDeleted;
    return Promise.resolve(live ? row : null);
  }

  findPage({ businessId, search, after, limit }: CallerProfilePageQuery) {
    const matches = (row: CallerProfileEntity) =>
      !search ||
      (row.getName() ?? '').toLowerCase().includes(search.text.toLowerCase()) ||
      (search.numberDigits !== null &&
        row.getPhoneNumber().endsWith(search.numberDigits));
    const isAfter = (row: CallerProfileEntity) =>
      !after ||
      row.lastCallAt < after.lastCallAt ||
      (row.lastCallAt.getTime() === after.lastCallAt.getTime() &&
        row.id < after.id);

    const page = [...this.rows.values()]
      .filter(
        (row) =>
          row.businessId === businessId &&
          !row.isDeleted &&
          matches(row) &&
          isAfter(row),
      )
      .sort(byNewestCall)
      .slice(0, limit);
    return Promise.resolve(page);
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
