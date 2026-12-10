import { ApiKeyEntity } from '@modules/api_key/domain/entities/api-key.entity';

export abstract class ApiKeyRepository {
  abstract findById(
    id: string,
    businessId: string,
  ): Promise<ApiKeyEntity | null>;

  abstract findBySecretHash(secretHash: string): Promise<ApiKeyEntity | null>;

  abstract findByBusiness(businessId: string): Promise<ApiKeyEntity[]>;

  abstract save(apiKey: ApiKeyEntity): Promise<void>;
}
