import type { Response } from 'express';

import { LoginUseCase } from '@modules/auth/application/usecases/login.usecase';
import { AuthController } from '@modules/auth/controllers/auth.controller';
import { IUserResponse } from '@shared/interfaces/user/user.interface';

// The real package ships ESM that Jest can't load; AuthGuard is not run here.
jest.mock('@nestjs/axios', () => ({ HttpService: class {} }));

const user = { user_id: 'usr_1' } as IUserResponse['user'];

describe('AuthController', () => {
  const responseStub = () => {
    const response = { cookie: jest.fn(), clearCookie: jest.fn() };
    return { response, asResponse: response as unknown as Response };
  };

  it('puts the session only in cookies, never in the body', async () => {
    const execute = jest
      .fn()
      .mockResolvedValue({ user, token: 'session-token' });
    const controller = new AuthController({
      execute,
    } as unknown as LoginUseCase);
    const { response, asResponse } = responseStub();

    const body = await controller.login({ loginCode: 'code' }, asResponse);

    expect(execute).toHaveBeenCalledWith('code');
    expect(body).toEqual({ user });
    expect(JSON.stringify(body)).not.toContain('session-token');
    expect(response.cookie).toHaveBeenCalledWith(
      'supportio_session',
      'session-token',
      expect.objectContaining({
        httpOnly: true,
        sameSite: 'strict',
        path: '/',
      }),
    );
    expect(response.cookie).toHaveBeenCalledWith(
      'supportio_csrf',
      expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      expect.objectContaining({ httpOnly: false, sameSite: 'strict' }),
    );
  });

  it('clears both cookies on logout with the options they were set with', () => {
    const controller = new AuthController({} as LoginUseCase);
    const { response, asResponse } = responseStub();

    expect(controller.logout(asResponse)).toEqual({ loggedOut: true });
    expect(response.clearCookie).toHaveBeenCalledWith(
      'supportio_session',
      expect.objectContaining({ path: '/', sameSite: 'strict' }),
    );
    expect(response.clearCookie).toHaveBeenCalledWith(
      'supportio_csrf',
      expect.objectContaining({ path: '/', sameSite: 'strict' }),
    );
  });
});
