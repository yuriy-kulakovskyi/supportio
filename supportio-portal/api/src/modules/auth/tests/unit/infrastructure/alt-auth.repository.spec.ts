import { HttpService } from '@nestjs/axios';
import { AxiosError, AxiosResponse } from 'axios';
import { of, throwError } from 'rxjs';

import { AltAuthRepository } from '@modules/auth/infrastructure/alt_auth/alt-auth.repository';
import { UpstreamUnavailableError } from '@shared/errors/upstream.error';

// The real package ships ESM that Jest can't load; the client is stubbed.
jest.mock('@nestjs/axios', () => ({ HttpService: class {} }));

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

const user = { user_id: 'usr_1', email: 'owner@acme.com' };

describe('AltAuthRepository', () => {
  const env = { ...process.env };
  let post: jest.Mock;
  let repository: AltAuthRepository;

  beforeEach(() => {
    process.env.VERIFY_TOKEN_URL = 'https://verify.example/user';
    process.env.ALT_AUTH_API_KEY = 'test-key';
    post = jest.fn();
    repository = new AltAuthRepository({ post } as unknown as HttpService);
  });

  afterEach(() => {
    process.env = { ...env };
  });

  it('exchanges the code without the API key and returns the session', async () => {
    post.mockReturnValue(
      of({ data: { success: true, token: 'session-token', user } }),
    );

    await expect(repository.exchangeLoginCode('code')).resolves.toEqual({
      user,
      token: 'session-token',
    });
    expect(post).toHaveBeenCalledWith('https://verify.example/user', {
      token: 'code',
    });
  });

  it.each([
    ['no token', { success: true, user }],
    ['no user', { success: true, token: 'session-token' }],
    ['success false', { success: false, token: 'session-token', user }],
  ])('treats an answer with %s as an invalid code', async (_case, data) => {
    post.mockReturnValue(of({ data }));

    await expect(repository.exchangeLoginCode('code')).resolves.toBeNull();
  });

  it.each([400, 401, 404])(
    'treats Alt Auth refusing with %s as an invalid code',
    async (status) => {
      post.mockReturnValue(throwError(() => failure(status)));

      await expect(repository.exchangeLoginCode('code')).resolves.toBeNull();
    },
  );

  it.each([500, 503, undefined])(
    'reports Alt Auth being down (%s) as unavailable',
    async (status) => {
      post.mockReturnValue(throwError(() => failure(status)));

      await expect(repository.exchangeLoginCode('code')).rejects.toThrow(
        UpstreamUnavailableError,
      );
    },
  );
});
