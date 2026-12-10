import { ApiKeyCredentialProvider } from '@modules/api_key/infrastructure/repositories/api-key-credential.provider';
import { ApiKeyEntity } from '@modules/api_key/domain/entities/api-key.entity';
import { ApiKeyNotFoundError } from '@modules/api_key/domain/errors/api-key.errors';
import { ApiKeyService } from '@modules/api_key/application/services/api-key.service';
import { ApiKeyRepository } from '@modules/api_key/infrastructure/repositories/api-key.repository';

class InMemoryApiKeyRepository extends ApiKeyRepository {
  readonly rows = new Map<string, ApiKeyEntity>();

  findById(id: string, businessId: string): Promise<ApiKeyEntity | null> {
    const key = this.rows.get(id);
    return Promise.resolve(key?.businessId === businessId ? key : null);
  }

  findBySecretHash(secretHash: string): Promise<ApiKeyEntity | null> {
    return Promise.resolve(
      [...this.rows.values()].find((key) => key.secretHash === secretHash) ??
        null,
    );
  }

  findByBusiness(businessId: string): Promise<ApiKeyEntity[]> {
    return Promise.resolve(
      [...this.rows.values()].filter((key) => key.businessId === businessId),
    );
  }

  save(apiKey: ApiKeyEntity): Promise<void> {
    this.rows.set(apiKey.id, apiKey);
    return Promise.resolve();
  }
}

class FakeApiKeyCredentialProvider extends ApiKeyCredentialProvider {
  create(): { secret: string; secretHash: string } {
    return { secret: 'sk_one-time-secret', secretHash: 'secret-hash' };
  }
}

describe('ApiKeyService', () => {
  let repository: InMemoryApiKeyRepository;
  let service: ApiKeyService;

  beforeEach(() => {
    repository = new InMemoryApiKeyRepository();
    service = new ApiKeyService(repository, new FakeApiKeyCredentialProvider());
  });

  it('stores the hash and returns the plaintext secret only at creation', async () => {
    const { apiKey, secret } = await service.create('business-id', [
      'component:read',
    ]);

    expect(secret).toBe('sk_one-time-secret');
    expect(apiKey.secretHash).toBe('secret-hash');
    expect(apiKey.secretHash).not.toBe(secret);
    expect(await service.findByBusiness('business-id')).toEqual([apiKey]);
  });

  it('revokes only a key owned by the business', async () => {
    const { apiKey } = await service.create('business-id', [
      'component:manage',
    ]);

    const revoked = await service.revoke(apiKey.id, 'business-id');

    expect(revoked.isRevoked).toBe(true);
    expect(revoked.revokedAt).toBeInstanceOf(Date);
  });

  it('returns not found for a key owned by another business', async () => {
    const { apiKey } = await service.create('business-id', ['component:read']);

    await expect(service.revoke(apiKey.id, 'other-business')).rejects.toThrow(
      ApiKeyNotFoundError,
    );
    expect(apiKey.isRevoked).toBe(false);
  });
});
