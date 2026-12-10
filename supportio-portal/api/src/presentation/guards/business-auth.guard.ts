import {
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { HttpService } from '@nestjs/axios';
import type { Request } from 'express';

import { AuthenticateApiKeyUseCase } from '@modules/api_key/application/usecases/authenticate-api-key.usecase';
import {
  ApiKeyScopeMissingError,
  InvalidApiKeyError,
} from '@modules/api_key/domain/errors/api-key.errors';
import { AllowApiKey } from '@presentation/decorators/allow-api-key.decorator';
import { AuthGuard } from '@presentation/guards/auth.guard';

export const API_KEY_HEADER = 'x-api-key';

type BusinessRequest = Request & { businessId?: string };

// For routes a business's own server may call: an `x-api-key` header is
// checked against the route's @AllowApiKey scope; without the header this is
// the plain session AuthGuard.
@Injectable()
export class BusinessAuthGuard extends AuthGuard {
  constructor(
    httpService: HttpService,
    private readonly reflector: Reflector,
    private readonly authenticateApiKey: AuthenticateApiKeyUseCase,
  ) {
    super(httpService);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<BusinessRequest>();
    const secret = request.headers[API_KEY_HEADER];
    if (secret === undefined) return super.canActivate(context);

    if (typeof secret !== 'string' || !secret) {
      throw new UnauthorizedException('Invalid API key');
    }

    const scope = this.reflector.get(AllowApiKey, context.getHandler());
    if (!scope) {
      throw new ForbiddenException('This route does not accept API keys');
    }

    try {
      const apiKey = await this.authenticateApiKey.execute({ secret, scope });
      request.businessId = apiKey.businessId;
      return true;
    } catch (error) {
      if (error instanceof InvalidApiKeyError) {
        throw new UnauthorizedException('Invalid API key');
      }
      if (error instanceof ApiKeyScopeMissingError) {
        throw new ForbiddenException(error.message);
      }
      throw error;
    }
  }
}
