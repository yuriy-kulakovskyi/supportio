import { HttpService } from '@nestjs/axios';
import { Logger } from '@nestjs/common';
import { AxiosError, AxiosResponse } from 'axios';
import { of, throwError } from 'rxjs';

import { VapiVoiceRepository } from '@modules/phone_number/infrastructure/vapi/vapi-voice.repository';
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

describe('VapiVoiceRepository', () => {
  let post: jest.Mock;
  let del: jest.Mock;
  let repository: VapiVoiceRepository;

  beforeEach(() => {
    post = jest.fn();
    del = jest.fn();
    repository = new VapiVoiceRepository(
      { post, delete: del } as unknown as HttpService,
      'vapi-key',
      { accountSid: 'AC123', authToken: 'secret' },
    );
  });

  it('imports a Twilio number with the platform credentials', async () => {
    post.mockReturnValue(of({ data: { id: 'vapi_1' } }));

    await expect(repository.importNumber('+14155550123')).resolves.toBe(
      'vapi_1',
    );
    expect(post).toHaveBeenCalledWith(
      'https://api.vapi.ai/phone-number',
      {
        provider: 'twilio',
        number: '+14155550123',
        twilioAccountSid: 'AC123',
        twilioAuthToken: 'secret',
      },
      { headers: { Authorization: 'Bearer vapi-key' } },
    );
  });

  it.each([undefined, 400, 503])(
    'reports Vapi as unavailable when an import fails with %p',
    async (status) => {
      post.mockReturnValue(throwError(() => failure(status)));

      await expect(repository.importNumber('+14155550123')).rejects.toThrow(
        UpstreamUnavailableError,
      );
    },
  );

  it('removes a number', async () => {
    del.mockReturnValue(of({ data: {} }));

    await repository.removeNumber('vapi_1');

    expect(del).toHaveBeenCalledWith(
      'https://api.vapi.ai/phone-number/vapi_1',
      {
        headers: { Authorization: 'Bearer vapi-key' },
      },
    );
  });

  it('treats a number that is already gone as removed', async () => {
    del.mockReturnValue(throwError(() => failure(404)));

    await expect(repository.removeNumber('vapi_1')).resolves.toBeUndefined();
  });

  it('reports Vapi as unavailable when a removal fails and logs the id for manual cleanup', async () => {
    const log = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    del.mockReturnValue(throwError(() => failure(500)));

    await expect(repository.removeNumber('vapi_1')).rejects.toThrow(
      UpstreamUnavailableError,
    );
    expect(log).toHaveBeenCalledWith(
      'Vapi number vapi_1 was not removed; remove it manually',
    );
    log.mockRestore();
  });
});
