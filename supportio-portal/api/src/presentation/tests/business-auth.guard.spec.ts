import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { HttpService } from '@nestjs/axios';

import { ApiKeyService } from '@modules/api_key/application/services/api-key.service';
import { AuthenticateApiKeyUseCase } from '@modules/api_key/application/usecases/authenticate-api-key.usecase';
import { ApiKeyScope } from '@modules/api_key/domain/entities/api-key.entity';
import { NodeApiKeySecretRepository } from '@modules/api_key/infrastructure/crypto/node-api-key-secret.repository';
import { InMemoryApiKeyRepository } from '@modules/api_key/tests/fakes/in-memory-api-key.repository';
import { AllowApiKey } from '@presentation/decorators/allow-api-key.decorator';
import { AuthGuard } from '@presentation/guards/auth.guard';
import { BusinessAuthGuard } from '@presentation/guards/business-auth.guard';

// The real package ships ESM that Jest can't load; the session path is
// AuthGuard's own and is stubbed below.
jest.mock('@nestjs/axios', () => ({ HttpService: class {} }));

type Request = { headers: Record<string, unknown>; businessId?: string };

class Routes {
  @AllowApiKey('component:read')
  read(this: void): void {}

  @AllowApiKey('component:manage')
  manage(this: void): void {}

  sessionOnly(this: void): void {}
}

const contextFor = (request: Request, route: keyof Routes): ExecutionContext =>
  ({
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => Routes.prototype[route],
  }) as unknown as ExecutionContext;

describe('BusinessAuthGuard', () => {
  let service: ApiKeyService;
  let guard: BusinessAuthGuard;

  const keyFor = async (scopes: ApiKeyScope[]) =>
    (await service.create('usr_1', scopes, new Date())).secret;

  beforeEach(() => {
    service = new ApiKeyService(
      new InMemoryApiKeyRepository(),
      new NodeApiKeySecretRepository(),
    );
    guard = new BusinessAuthGuard(
      {} as HttpService,
      new Reflector(),
      new AuthenticateApiKeyUseCase(service),
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('puts the key’s business on the request', async () => {
    const request: Request = {
      headers: { 'x-api-key': await keyFor(['component:read']) },
    };

    await expect(guard.canActivate(contextFor(request, 'read'))).resolves.toBe(
      true,
    );
    expect(request.businessId).toBe('usr_1');
  });

  it('falls back to the session check without the header', async () => {
    const session = jest
      .spyOn(AuthGuard.prototype, 'canActivate')
      .mockResolvedValue(true);

    await guard.canActivate(contextFor({ headers: {} }, 'read'));

    expect(session).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['an unknown key', 'sk_unknown'],
    ['an empty key', ''],
    ['a repeated header', ['sk_a', 'sk_b']],
  ])('answers 401 for %s', async (_case, secret) => {
    const request: Request = { headers: { 'x-api-key': secret } };

    await expect(
      guard.canActivate(contextFor(request, 'read')),
    ).rejects.toThrow(UnauthorizedException);
    expect(request.businessId).toBeUndefined();
  });

  it('answers 403 for a key without the route’s scope', async () => {
    const request: Request = {
      headers: { 'x-api-key': await keyFor(['component:read']) },
    };

    await expect(
      guard.canActivate(contextFor(request, 'manage')),
    ).rejects.toThrow(ForbiddenException);
  });

  it('answers 403 for a key on a session-only route', async () => {
    const request: Request = {
      headers: { 'x-api-key': await keyFor(['component:manage']) },
    };

    await expect(
      guard.canActivate(contextFor(request, 'sessionOnly')),
    ).rejects.toThrow(ForbiddenException);
  });
});
