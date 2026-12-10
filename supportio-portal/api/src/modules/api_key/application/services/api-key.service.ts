import { randomUUID } from 'node:crypto';

import { ApiKeyCredentialProvider } from '@modules/api_key/infrastructure/repositories/api-key-credential.provider';
import {
  ApiKeyEntity,
  ApiKeyScope,
} from '@modules/api_key/domain/entities/api-key.entity';
import {
  ApiKeyNotFoundError,
  ApiKeyRevokedError,
} from '@modules/api_key/domain/errors/api-key.errors';
import { ApiKeyRepository } from '@modules/api_key/infrastructure/repositories/api-key.repository';

export interface CreatedApiKey {
  apiKey: ApiKeyEntity;
  secret: string;
}

export class ApiKeyService {
  constructor(
    private readonly apiKeys: ApiKeyRepository,
    private readonly credentials: ApiKeyCredentialProvider,
  ) {}

  async create(
    businessId: string,
    scopes: readonly ApiKeyScope[],
  ): Promise<CreatedApiKey> {
    const { secret, secretHash } = this.credentials.create();
    const apiKey = new ApiKeyEntity(
      randomUUID(),
      businessId,
      secretHash,
      scopes,
      new Date(),
      null,
      null,
    );
    await this.apiKeys.save(apiKey);
    return { apiKey, secret };
  }

  findByBusiness(businessId: string): Promise<ApiKeyEntity[]> {
    return this.apiKeys.findByBusiness(businessId);
  }

  async revoke(id: string, businessId: string): Promise<ApiKeyEntity> {
    const apiKey = await this.apiKeys.findById(id, businessId);
    if (!apiKey) throw new ApiKeyNotFoundError();

    apiKey.revoke(new Date());
    await this.apiKeys.save(apiKey);
    return apiKey;
  }

  async rotate(id: string, businessId: string): Promise<CreatedApiKey> {
    const apiKey = await this.apiKeys.findById(id, businessId);
    if (!apiKey) throw new ApiKeyNotFoundError();
    if (apiKey.isRevoked) throw new ApiKeyRevokedError();

    const { secret, secretHash } = this.credentials.create();
    apiKey.rotateSecret(secretHash);
    await this.apiKeys.save(apiKey);
    return { apiKey, secret };
  }
}
