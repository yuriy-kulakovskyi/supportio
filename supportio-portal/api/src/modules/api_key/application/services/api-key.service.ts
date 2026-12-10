import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import {
  ApiKeyEntity,
  ApiKeyScope,
} from '@modules/api_key/domain/entities/api-key.entity';
import {
  ApiKeyNotFoundError,
  ApiKeyRevokedError,
} from '@modules/api_key/domain/errors/api-key.errors';
import { ApiKeySecretRepository } from '@modules/api_key/infrastructure/repositories/api-key-secret.repository';
import { ApiKeyRepository } from '@modules/api_key/infrastructure/repositories/api-key.repository';

export interface CreatedApiKey {
  apiKey: ApiKeyEntity;
  secret: string;
}

@Injectable()
export class ApiKeyService {
  constructor(
    private readonly apiKeys: ApiKeyRepository,
    private readonly secrets: ApiKeySecretRepository,
  ) {}

  async create(
    businessId: string,
    scopes: readonly ApiKeyScope[],
    now: Date,
  ): Promise<CreatedApiKey> {
    const { secret, secretHash } = this.secrets.create();
    const apiKey = new ApiKeyEntity(
      randomUUID(),
      businessId,
      secretHash,
      scopes,
      now,
      null,
      null,
    );
    await this.apiKeys.save(apiKey);
    return { apiKey, secret };
  }

  findBySecret(secret: string): Promise<ApiKeyEntity | null> {
    return this.apiKeys.findBySecretHash(this.secrets.hash(secret));
  }

  save(apiKey: ApiKeyEntity): Promise<void> {
    return this.apiKeys.save(apiKey);
  }

  findByBusiness(businessId: string): Promise<ApiKeyEntity[]> {
    return this.apiKeys.findByBusiness(businessId);
  }

  async revoke(
    id: string,
    businessId: string,
    now: Date,
  ): Promise<ApiKeyEntity> {
    const apiKey = await this.apiKeys.findById(id, businessId);
    if (!apiKey) throw new ApiKeyNotFoundError();

    apiKey.revoke(now);
    await this.apiKeys.save(apiKey);
    return apiKey;
  }

  async rotate(id: string, businessId: string): Promise<CreatedApiKey> {
    const apiKey = await this.apiKeys.findById(id, businessId);
    if (!apiKey) throw new ApiKeyNotFoundError();
    if (apiKey.isRevoked) throw new ApiKeyRevokedError();

    const { secret, secretHash } = this.secrets.create();
    apiKey.rotateSecret(secretHash);
    await this.apiKeys.save(apiKey);
    return { apiKey, secret };
  }
}
