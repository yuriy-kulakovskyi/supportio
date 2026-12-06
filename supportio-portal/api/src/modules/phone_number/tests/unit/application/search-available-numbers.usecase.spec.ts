import { TelephonyService } from '@modules/phone_number/application/services/telephony.service';
import { SearchAvailableNumbersUseCase } from '@modules/phone_number/application/usecases/search-available-numbers.usecase';
import { UnsupportedCountryError } from '@modules/phone_number/domain/errors/phone-number.errors';
import { AvailablePhoneNumber } from '@modules/phone_number/domain/value_objects/available-phone-number';
import { FakeTelephonyProvider } from '@modules/phone_number/tests/fakes/fake-telephony.provider';

const offered = (number: string, country = 'US'): AvailablePhoneNumber => ({
  number,
  locality: 'San Francisco',
  region: 'CA',
  country,
  capabilities: { voice: true, sms: true },
});

describe('SearchAvailableNumbersUseCase', () => {
  let provider: FakeTelephonyProvider;
  let useCase: SearchAvailableNumbersUseCase;

  beforeEach(() => {
    provider = new FakeTelephonyProvider();
    useCase = new SearchAvailableNumbersUseCase(new TelephonyService(provider));
  });

  it('returns what the provider offers for the criteria', async () => {
    provider.available = [
      offered('+14155550100'),
      offered('+14155550101'),
      offered('+14165550100', 'CA'),
    ];

    const numbers = await useCase.execute({ country: 'us', limit: 1 });

    expect(numbers).toEqual([offered('+14155550100')]);
    expect(provider.searches).toHaveLength(1);
    expect(provider.searches[0].country).toBe('US');
    expect(provider.searches[0].limit).toBe(1);
  });

  it('passes the optional filters on to the provider', async () => {
    await useCase.execute({ country: 'US', areaCode: '415', contains: '55' });

    expect(provider.searches[0].areaCode).toBe('415');
    expect(provider.searches[0].contains).toBe('55');
  });

  it('rejects an unsupported country without asking the provider', async () => {
    await expect(useCase.execute({ country: 'GB' })).rejects.toThrow(
      UnsupportedCountryError,
    );
    expect(provider.searches).toHaveLength(0);
  });
});
