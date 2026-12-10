import { ApiKeyService } from '@modules/api_key/application/services/api-key.service';
import { AuthenticateApiKeyUseCase } from '@modules/api_key/application/usecases/authenticate-api-key.usecase';
import {
  ApiKeyScopeMissingError,
  InvalidApiKeyError,
} from '@modules/api_key/domain/errors/api-key.errors';
import { NodeApiKeySecretRepository } from '@modules/api_key/infrastructure/crypto/node-api-key-secret.repository';
import { InMemoryApiKeyRepository } from '@modules/api_key/tests/fakes/in-memory-api-key.repository';

const CREATED_AT = new Date('2026-12-01T10:00:00.000Z');
const NOW = new Date('2026-12-10T10:00:00.000Z');

describe('AuthenticateApiKeyUseCase', () => {
  let service: ApiKeyService;
  let useCase: AuthenticateApiKeyUseCase;

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(NOW);
    service = new ApiKeyService(
      new InMemoryApiKeyRepository(),
      new NodeApiKeySecretRepository(),
    );
    useCase = new AuthenticateApiKeyUseCase(service);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('accepts a live key with the scope and records its use', async () => {
    const { apiKey, secret } = await service.create(
      'business-id',
      ['component:read'],
      CREATED_AT,
    );

    const authenticated = await useCase.execute({
      secret,
      scope: 'component:read',
    });

    expect(authenticated).toBe(apiKey);
    expect(authenticated.businessId).toBe('business-id');
    expect(authenticated.lastUsedAt).toEqual(NOW);
  });

  it('rejects an unknown secret', async () => {
    await expect(
      useCase.execute({ secret: 'sk_unknown', scope: 'component:read' }),
    ).rejects.toThrow(InvalidApiKeyError);
  });

  it('rejects a revoked key the same way as an unknown one', async () => {
    const { apiKey, secret } = await service.create(
      'business-id',
      ['component:read'],
      CREATED_AT,
    );
    await service.revoke(apiKey.id, 'business-id', CREATED_AT);

    await expect(
      useCase.execute({ secret, scope: 'component:read' }),
    ).rejects.toThrow(InvalidApiKeyError);
    expect(apiKey.lastUsedAt).toBeNull();
  });

  it('rejects the old secret after a rotation', async () => {
    const { apiKey, secret } = await service.create(
      'business-id',
      ['component:read'],
      CREATED_AT,
    );
    const rotated = await service.rotate(apiKey.id, 'business-id');

    await expect(
      useCase.execute({ secret, scope: 'component:read' }),
    ).rejects.toThrow(InvalidApiKeyError);
    await expect(
      useCase.execute({ secret: rotated.secret, scope: 'component:read' }),
    ).resolves.toBe(apiKey);
  });

  it('rejects a key without the scope', async () => {
    const { secret } = await service.create(
      'business-id',
      ['component:read'],
      CREATED_AT,
    );

    await expect(
      useCase.execute({ secret, scope: 'component:manage' }),
    ).rejects.toThrow(ApiKeyScopeMissingError);
  });
});
