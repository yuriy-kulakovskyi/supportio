import { HttpService } from '@nestjs/axios';
import { Logger } from '@nestjs/common';
import { AxiosError, AxiosHeaders, AxiosResponse } from 'axios';
import { of, throwError } from 'rxjs';

import { NumberSearchCriteria } from '@modules/phone_number/domain/value_objects/number-search-criteria';
import { TwilioTelephonyRepository } from '@modules/phone_number/infrastructure/twilio/twilio-telephony.repository';
import { UpstreamUnavailableError } from '@shared/errors/upstream.error';

const failure = (status?: number, data: object = {}): AxiosError =>
  new AxiosError(
    'request failed',
    undefined,
    undefined,
    undefined,
    status === undefined
      ? undefined
      : ({ status, data, headers: {} } as AxiosResponse),
  );

const ACCOUNT_URL = 'https://api.twilio.com/2010-04-01/Accounts/AC123';
const AUTH = { auth: { username: 'AC123', password: 'secret' } };

describe('TwilioTelephonyRepository', () => {
  let get: jest.Mock;
  let post: jest.Mock;
  let del: jest.Mock;
  let repository: TwilioTelephonyRepository;

  beforeEach(() => {
    get = jest.fn();
    post = jest.fn();
    del = jest.fn();
    repository = new TwilioTelephonyRepository(
      { get, post, delete: del } as unknown as HttpService,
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

  it('buys a number and returns its SID', async () => {
    post.mockReturnValue(of({ data: { sid: 'PN1' } }));

    await expect(repository.purchase('+14155550123')).resolves.toBe('PN1');
    expect(post).toHaveBeenCalledWith(
      `${ACCOUNT_URL}/IncomingPhoneNumbers.json`,
      new URLSearchParams({ PhoneNumber: '+14155550123' }),
      AUTH,
    );
  });

  it('answers null when someone else bought the number first', async () => {
    post.mockReturnValue(throwError(() => failure(400, { code: 21422 })));

    await expect(repository.purchase('+14155550123')).resolves.toBeNull();
  });

  it.each([
    [undefined, {}],
    [400, { code: 21421 }],
    [500, {}],
  ])(
    'reports Twilio as unavailable when a purchase fails with %p',
    async (status, data) => {
      post.mockReturnValue(throwError(() => failure(status, data)));

      await expect(repository.purchase('+14155550123')).rejects.toThrow(
        UpstreamUnavailableError,
      );
    },
  );

  it('releases a number', async () => {
    del.mockReturnValue(of({ data: '' }));

    await repository.release('PN1');

    expect(del).toHaveBeenCalledWith(
      `${ACCOUNT_URL}/IncomingPhoneNumbers/PN1.json`,
      AUTH,
    );
  });

  it('treats a number that is already gone as released', async () => {
    del.mockReturnValue(throwError(() => failure(404)));

    await expect(repository.release('PN1')).resolves.toBeUndefined();
  });

  it('reports Twilio as unavailable when a release fails and logs the SID for manual cleanup', async () => {
    const log = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    del.mockReturnValue(throwError(() => failure(503)));

    await expect(repository.release('PN1')).rejects.toThrow(
      UpstreamUnavailableError,
    );
    expect(log).toHaveBeenCalledWith(
      'Twilio number PN1 was not released; release it manually',
    );
    log.mockRestore();
  });
});
