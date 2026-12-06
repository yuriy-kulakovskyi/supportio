import { HttpService } from '@nestjs/axios';
import { AxiosError, AxiosHeaders, AxiosResponse } from 'axios';
import { of, throwError } from 'rxjs';

import { NumberSearchCriteria } from '@modules/phone_number/domain/value_objects/number-search-criteria';
import { TwilioTelephonyRepository } from '@modules/phone_number/infrastructure/twilio/twilio-telephony.repository';
import { UpstreamUnavailableError } from '@shared/errors/upstream.error';

const failure = (status?: number): AxiosError =>
  new AxiosError(
    'request failed',
    undefined,
    undefined,
    undefined,
    status === undefined
      ? undefined
      : ({ status, data: {}, headers: {} } as AxiosResponse),
  );

describe('TwilioTelephonyRepository', () => {
  let get: jest.Mock;
  let repository: TwilioTelephonyRepository;

  beforeEach(() => {
    get = jest.fn();
    repository = new TwilioTelephonyRepository(
      { get } as unknown as HttpService,
      'AC123',
      'secret',
    );
  });

  it('asks Twilio for local numbers with the criteria and maps them', async () => {
    get.mockReturnValue(
      of({
        data: {
          available_phone_numbers: [
            {
              phone_number: '+14155550100',
              locality: 'San Francisco',
              region: 'CA',
              iso_country: 'US',
              capabilities: { voice: true, SMS: true, MMS: false },
            },
            {
              phone_number: '+14155550101',
              locality: '',
              region: null,
              iso_country: 'US',
              capabilities: { voice: true },
            },
          ],
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config: { headers: new AxiosHeaders() },
      }),
    );

    const numbers = await repository.searchAvailable(
      new NumberSearchCriteria({ country: 'US', areaCode: '415', limit: 2 }),
    );

    expect(get).toHaveBeenCalledWith(
      'https://api.twilio.com/2010-04-01/Accounts/AC123/AvailablePhoneNumbers/US/Local.json',
      {
        auth: { username: 'AC123', password: 'secret' },
        params: { AreaCode: '415', Contains: undefined, PageSize: 2 },
      },
    );
    expect(numbers).toEqual([
      {
        number: '+14155550100',
        locality: 'San Francisco',
        region: 'CA',
        country: 'US',
        capabilities: { voice: true, sms: true },
      },
      {
        number: '+14155550101',
        locality: null,
        region: null,
        country: 'US',
        capabilities: { voice: true, sms: false },
      },
    ]);
  });

  it('treats a country with no local inventory as nothing on offer', async () => {
    get.mockReturnValue(throwError(() => failure(404)));

    await expect(
      repository.searchAvailable(new NumberSearchCriteria({ country: 'CA' })),
    ).resolves.toEqual([]);
  });

  it.each([undefined, 401, 503])(
    'reports Twilio as unavailable on %p',
    async (status) => {
      get.mockReturnValue(throwError(() => failure(status)));

      await expect(
        repository.searchAvailable(new NumberSearchCriteria({ country: 'US' })),
      ).rejects.toThrow(UpstreamUnavailableError);
    },
  );
});
