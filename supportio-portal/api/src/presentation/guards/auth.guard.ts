import {
  BadGatewayException,
  CanActivate,
  ExecutionContext,
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';

import { isAxiosError } from 'axios';
import type { Request } from 'express';

import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';

import { IUserResponse } from '@shared/interfaces/user/user.interface';

type AuthenticatedRequest = Request & {
  user?: IUserResponse['user'];
  businessId?: string;
};

@Injectable()
export class AuthGuard implements CanActivate {
  private readonly logger = new Logger(AuthGuard.name);

  constructor(private readonly httpService: HttpService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = request.headers['authorization'];
    const [type, token] = header?.split(' ') ?? [];

    if (type?.toLowerCase() !== 'bearer')
      throw new UnauthorizedException('Invalid authorization type');
    if (!token)
      throw new UnauthorizedException('Authorization token is missing');

    if (!process.env.VERIFY_TOKEN_URL) {
      throw new InternalServerErrorException(
        'Token verification URL is not configured',
      );
    }

    if (!process.env.ALT_AUTH_API_KEY) {
      throw new InternalServerErrorException('API key is not configured');
    }

    try {
      const { data } = await firstValueFrom(
        this.httpService.post<IUserResponse>(process.env.VERIFY_TOKEN_URL, {
          token,
          api_key: process.env.ALT_AUTH_API_KEY,
        }),
      );

      if (!data || !data.success) {
        throw new UnauthorizedException('Token verification failed');
      }

      if (!data.user || !data.user.user_id)
        throw new UnauthorizedException('User not found');

      request.user = data.user;
      // A business is an Alt Auth user, so its id is the user_id.
      request.businessId = data.user.user_id;
      return true;
    } catch (error) {
      if (error instanceof HttpException) throw error;

      if (isAxiosError<{ message?: string }>(error)) {
        if (error.response?.status === 401) {
          // Alt Auth also answers 401 when our API key is wrong. That is our
          // misconfiguration, so it must not tell the client to log in again.
          const reason = error.response.data?.message ?? '';
          if (/api[_ ]?key/i.test(reason)) {
            this.logger.error(`Alt Auth rejected the API key: ${reason}`);
            throw new InternalServerErrorException(
              'Token verification is misconfigured',
            );
          }
          throw new UnauthorizedException('Invalid token');
        }
        throw new BadGatewayException('Token verification service failed');
      }

      throw error;
    }
  }
}
