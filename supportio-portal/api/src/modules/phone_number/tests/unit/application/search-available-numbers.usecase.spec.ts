import { TelephonyService } from '@modules/phone_number/application/services/telephony.service';
import { SearchAvailableNumbersUseCase } from '@modules/phone_number/application/usecases/search-available-numbers.usecase';
import { UnsupportedCountryError } from '@modules/phone_number/domain/errors/phone-number.errors';
import { AvailablePhoneNumber } from '@modules/phone_number/domain/value_objects/available-phone-number';
import { FakeTelephonyRepository } from '@modules/phone_number/tests/fakes/fake-telephony.repository';

const offered = (number: string, country = 'US'): AvailablePhoneNumber => ({
  number,
  locality: 'San Francisco',
  region: 'CA',
  country,
  capabilities: { voice: true, sms: true },
});

describe('SearchAvailableNumbersUseCase', () => {
  let repository: FakeTelephonyRepository;
  let useCase: SearchAvailableNumbersUseCase;

  beforeEach(() => {
    repository = new FakeTelephonyRepository();
    useCase = new SearchAvailableNumbersUseCase(
      new TelephonyService(repository),
    );
  });

  it('returns what the repository offers for the criteria', async () => {
    repository.available = [
      offered('+14155550100'),
      offered('+14155550101'),
      offered('+14165550100', 'CA'),
    ];

    const numbers = await useCase.execute({ country: 'us', limit: 1 });

    expect(numbers).toEqual([offered('+14155550100')]);
    expect(repository.searches).toHaveLength(1);
    expect(repository.searches[0].country).toBe('US');
    expect(repository.searches[0].limit).toBe(1);
  });

  it('passes the optional filters on to the repository', async () => {
    await useCase.execute({ country: 'US', areaCode: '415', contains: '55' });

    expect(repository.searches[0].areaCode).toBe('415');
    expect(repository.searches[0].contains).toBe('55');
  });

  it('rejects an unsupported country without asking the repository', async () => {
    await expect(useCase.execute({ country: 'GB' })).rejects.toThrow(
      UnsupportedCountryError,
    );
    expect(repository.searches).toHaveLength(0);
  });
});
