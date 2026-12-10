import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { of } from 'rxjs';

import { AuthGuard } from '@presentation/guards/auth.guard';
import { CsrfGuard } from '@presentation/guards/csrf.guard';
import { IUserResponse } from '@shared/interfaces/user/user.interface';

// The real package ships ESM that Jest can't load; Alt Auth is stubbed below.
jest.mock('@nestjs/axios', () => ({ HttpService: class {} }));

type Request = {
  method: string;
  headers: Record<string, string | undefined>;
  businessId?: string;
  user?: IUserResponse['user'];
};

const user: IUserResponse['user'] = {
  user_id: 'usr_1',
  email: 'owner@acme.com',
  first_name: 'Owner',
  last_name: 'Acme',
  role: 'user',
  picture: '',
  external_id: '',
};

const SESSION = 'supportio_session=session-token';
const CSRF = 'supportio_csrf=csrf-token';

const contextFor = (request: Request): ExecutionContext =>
  ({
    switchToHttp: () => ({ getRequest: () => request }),
  }) as unknown as ExecutionContext;

describe('AuthGuard', () => {
  const env = { ...process.env };
  let post: jest.Mock;
  let guard: AuthGuard;

  beforeEach(() => {
    process.env.VERIFY_TOKEN_URL = 'https://verify.example/user';
    process.env.ALT_AUTH_API_KEY = 'test-key';
    post = jest.fn().mockReturnValue(of({ data: { success: true, user } }));
    guard = new AuthGuard({ post } as unknown as HttpService);
  });

  afterEach(() => {
    process.env = { ...env };
  });

  it('verifies the session cookie and puts the business on the request', async () => {
    const request: Request = {
      method: 'POST',
      headers: { cookie: `${SESSION}; ${CSRF}`, 'x-csrf-token': 'csrf-token' },
    };

    await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);
    expect(request).toMatchObject({ businessId: 'usr_1', user });
    expect(post).toHaveBeenCalledWith('https://verify.example/user', {
      token: 'session-token',
      api_key: 'test-key',
    });
  });

  it('lets a cookie read through without a CSRF header', async () => {
    const request: Request = { method: 'GET', headers: { cookie: SESSION } };

    await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);
  });

  it.each([
    ['no header', { cookie: `${SESSION}; ${CSRF}` }],
    ['no CSRF cookie', { cookie: SESSION, 'x-csrf-token': 'csrf-token' }],
    [
      'a different header',
      { cookie: `${SESSION}; ${CSRF}`, 'x-csrf-token': 'other' },
    ],
  ])(
    'refuses a cookie change with %s, before asking Alt Auth',
    async (_case, headers) => {
      const request: Request = { method: 'DELETE', headers };

      await expect(guard.canActivate(contextFor(request))).rejects.toThrow(
        ForbiddenException,
      );
      expect(post).not.toHaveBeenCalled();
    },
  );

  it('needs no CSRF token with a Bearer header', async () => {
    const request: Request = {
      method: 'POST',
      headers: { authorization: 'Bearer bearer-token', cookie: SESSION },
    };

    await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);
    expect(post).toHaveBeenCalledWith(
      'https://verify.example/user',
      expect.objectContaining({ token: 'bearer-token' }),
    );
  });

  it.each([
    ['no credentials', {}],
    ['a duplicated session cookie', { cookie: `${SESSION}; ${SESSION}` }],
    ['a malformed Authorization header', { authorization: 'Basic abc' }],
  ])('answers 401 for %s', async (_case, headers) => {
    const request: Request = { method: 'GET', headers };

    await expect(guard.canActivate(contextFor(request))).rejects.toThrow(
      UnauthorizedException,
    );
    expect(post).not.toHaveBeenCalled();
  });
});

describe('CsrfGuard', () => {
  it('passes a matching token without a live session check', () => {
    const request: Request = {
      method: 'POST',
      headers: { cookie: `${SESSION}; ${CSRF}`, 'x-csrf-token': 'csrf-token' },
    };

    expect(new CsrfGuard().canActivate(contextFor(request))).toBe(true);
  });

  it('refuses a cookie change without the token', () => {
    const request: Request = {
      method: 'POST',
      headers: { cookie: `${SESSION}; ${CSRF}` },
    };

    expect(() => new CsrfGuard().canActivate(contextFor(request))).toThrow(
      ForbiddenException,
    );
  });
});
