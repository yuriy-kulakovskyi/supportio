import { ApiKeyEntity } from '@modules/api_key/domain/entities/api-key.entity';
import { ApiKeyRepository } from '@modules/api_key/infrastructure/repositories/api-key.repository';

export class InMemoryApiKeyRepository extends ApiKeyRepository {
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
