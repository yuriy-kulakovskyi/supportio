import {
  BadGatewayException,
  CanActivate,
  ExecutionContext,
  HttpException,
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';

import { isAxiosError } from 'axios';
import type { Request } from 'express';

import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';

import { IUserResponse } from '@shared/interfaces/user/user.interface';

type AuthenticatedRequest = Request & { user?: IUserResponse['user'] };

@Injectable()
export class AuthGuard implements CanActivate {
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

    if (!process.env.API_KEY) {
      throw new InternalServerErrorException('API key is not configured');
    }

    try {
      const { data } = await firstValueFrom(
        this.httpService.post<IUserResponse>(process.env.VERIFY_TOKEN_URL, {
          token,
          api_key: process.env.API_KEY,
        }),
      );

      if (!data || !data.success) {
        throw new UnauthorizedException('Token verification failed');
      }

      if (!data.user || !data.user.user_id)
        throw new UnauthorizedException('User not found');

      request.user = data.user;
      return true;
    } catch (error) {
      if (error instanceof HttpException) throw error;

      if (isAxiosError(error)) {
        if (error.response?.status === 401) {
          throw new UnauthorizedException('Invalid token');
        }
        throw new BadGatewayException('Token verification service failed');
      }

      throw error;
    }
  }
}
