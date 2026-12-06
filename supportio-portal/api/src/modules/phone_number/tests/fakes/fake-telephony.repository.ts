import { AvailablePhoneNumber } from '@modules/phone_number/domain/value_objects/available-phone-number';
import { NumberSearchCriteria } from '@modules/phone_number/domain/value_objects/number-search-criteria';
import { TelephonyRepository } from '@modules/phone_number/infrastructure/repositories/telephony.repository';
import { UpstreamUnavailableError } from '@shared/errors/upstream.error';

export class FakeTelephonyRepository extends TelephonyRepository {
  available: AvailablePhoneNumber[] = [];
  readonly searches: NumberSearchCriteria[] = [];
  // provider id → number
  readonly owned = new Map<string, string>();
  readonly released: string[] = [];
  // Numbers someone outside the platform bought first.
  readonly soldOut = new Set<string>();
  failPurchase = false;
  failRelease = false;

  searchAvailable(
    criteria: NumberSearchCriteria,
  ): Promise<AvailablePhoneNumber[]> {
    this.searches.push(criteria);
    return Promise.resolve(
      this.available
        .filter((n) => n.country === criteria.country)
        .slice(0, criteria.limit),
    );
  }

  purchase(number: string): Promise<string | null> {
    if (this.failPurchase) {
      return Promise.reject(new UpstreamUnavailableError('Twilio is down.'));
    }
    if (this.soldOut.has(number)) return Promise.resolve(null);
    const providerId = `PN${this.owned.size + this.released.length + 1}`;
    this.owned.set(providerId, number);
    return Promise.resolve(providerId);
  }

  release(providerId: string): Promise<void> {
    if (this.failRelease) {
      return Promise.reject(new UpstreamUnavailableError('Twilio is down.'));
    }
    this.owned.delete(providerId);
    this.released.push(providerId);
    return Promise.resolve();
  }
}
