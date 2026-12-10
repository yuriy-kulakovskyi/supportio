import {
  ApiKeyNotFoundError,
  ApiKeyRevokedError,
} from '@modules/api_key/domain/errors/api-key.errors';
import { ApiKeyService } from '@modules/api_key/application/services/api-key.service';
import {
  ApiKeySecret,
  ApiKeySecretRepository,
} from '@modules/api_key/infrastructure/repositories/api-key-secret.repository';
import { InMemoryApiKeyRepository } from '@modules/api_key/tests/fakes/in-memory-api-key.repository';

class FakeApiKeySecretRepository extends ApiKeySecretRepository {
  private issued = 0;

  create(): ApiKeySecret {
    this.issued += 1;
    return {
      secret: `sk_one-time-secret-${this.issued}`,
      secretHash: this.hash(`sk_one-time-secret-${this.issued}`),
    };
  }

  hash(secret: string): string {
    return secret.replace('sk_one-time-secret', 'secret-hash');
  }
}

const CREATED_AT = new Date('2026-12-01T10:00:00.000Z');
const REVOKED_AT = new Date('2026-12-02T10:00:00.000Z');

describe('ApiKeyService', () => {
  let repository: InMemoryApiKeyRepository;
  let service: ApiKeyService;

  beforeEach(() => {
    repository = new InMemoryApiKeyRepository();
    service = new ApiKeyService(repository, new FakeApiKeySecretRepository());
  });

  it('stores the hash and returns the plaintext secret only at creation', async () => {
    const { apiKey, secret } = await service.create(
      'business-id',
      ['component:read'],
      CREATED_AT,
    );

    expect(secret).toBe('sk_one-time-secret-1');
    expect(apiKey.secretHash).toBe('secret-hash-1');
    expect(apiKey.createdAt).toEqual(CREATED_AT);
    expect(await service.findByBusiness('business-id')).toEqual([apiKey]);
  });

  it('finds a key by its presented secret', async () => {
    const { apiKey, secret } = await service.create(
      'business-id',
      ['component:read'],
      CREATED_AT,
    );

    expect(await service.findBySecret(secret)).toBe(apiKey);
    expect(await service.findBySecret('sk_unknown')).toBeNull();
  });

  it('revokes only a key owned by the business', async () => {
    const { apiKey } = await service.create(
      'business-id',
      ['component:manage'],
      CREATED_AT,
    );

    const revoked = await service.revoke(apiKey.id, 'business-id', REVOKED_AT);

    expect(revoked.isRevoked).toBe(true);
    expect(revoked.revokedAt).toEqual(REVOKED_AT);
  });

  it('returns not found for a key owned by another business', async () => {
    const { apiKey } = await service.create(
      'business-id',
      ['component:read'],
      CREATED_AT,
    );

    await expect(
      service.revoke(apiKey.id, 'other-business', REVOKED_AT),
    ).rejects.toThrow(ApiKeyNotFoundError);
    await expect(service.rotate(apiKey.id, 'other-business')).rejects.toThrow(
      ApiKeyNotFoundError,
    );
    expect(apiKey.isRevoked).toBe(false);
  });

  it('rotates to a new secret and keeps the original creation time', async () => {
    const { apiKey } = await service.create(
      'business-id',
      ['component:read'],
      CREATED_AT,
    );

    const rotated = await service.rotate(apiKey.id, 'business-id');

    expect(rotated.secret).toBe('sk_one-time-secret-2');
    expect(rotated.apiKey.secretHash).toBe('secret-hash-2');
    expect(rotated.apiKey.createdAt).toEqual(CREATED_AT);
  });

  it('refuses to rotate a revoked key', async () => {
    const { apiKey } = await service.create(
      'business-id',
      ['component:read'],
      CREATED_AT,
    );
    await service.revoke(apiKey.id, 'business-id', REVOKED_AT);

    await expect(service.rotate(apiKey.id, 'business-id')).rejects.toThrow(
      ApiKeyRevokedError,
    );
    expect(apiKey.secretHash).toBe('secret-hash-1');
  });
});
