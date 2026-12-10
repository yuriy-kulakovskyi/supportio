import { HttpService } from '@nestjs/axios';
import { Injectable } from '@nestjs/common';
import { isAxiosError } from 'axios';
import { firstValueFrom } from 'rxjs';

import {
  AuthIdentity,
  AuthRepository,
} from '@modules/auth/infrastructure/repositories/auth.repository';
import { requireEnv } from '@infrastructure/config/require-env';
import { UpstreamUnavailableError } from '@shared/errors/upstream.error';
import { IUserResponse } from '@shared/interfaces/user/user.interface';

type LoginResponse = IUserResponse & { token?: string };

@Injectable()
export class AltAuthRepository extends AuthRepository {
  constructor(private readonly httpService: HttpService) {
    super();
  }

  async exchangeLoginCode(loginCode: string): Promise<AuthIdentity | null> {
    let data: LoginResponse;
    try {
      // Without the API key on purpose: with it Alt Auth only verifies and
      // returns no session token. The key is for AuthGuard's later checks.
      ({ data } = await firstValueFrom(
        this.httpService.post<LoginResponse>(requireEnv('VERIFY_TOKEN_URL'), {
          token: loginCode,
        }),
      ));
    } catch (error) {
      // A 4xx is Alt Auth refusing the code; anything else is Alt Auth down.
      const status = isAxiosError(error) ? error.response?.status : undefined;
      if (status !== undefined && status >= 400 && status < 500) return null;
      throw new UpstreamUnavailableError('Login service is unavailable.');
    }

    if (
      !data?.success ||
      !data.user?.user_id ||
      !data.user.email ||
      !data.token
    ) {
      return null;
    }

    return { user: data.user, token: data.token };
  }
}
