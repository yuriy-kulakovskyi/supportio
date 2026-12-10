import { Injectable } from '@nestjs/common';

import { ApiKeyScope } from '@modules/api_key/domain/entities/api-key.entity';
import {
  ApiKeyService,
  CreatedApiKey,
} from '@modules/api_key/application/services/api-key.service';

@Injectable()
export class CreateApiKeyUseCase {
  constructor(private readonly apiKeys: ApiKeyService) {}

  execute(
    businessId: string,
    scopes: readonly ApiKeyScope[],
  ): Promise<CreatedApiKey> {
    return this.apiKeys.create(businessId, scopes, new Date());
  }
}
