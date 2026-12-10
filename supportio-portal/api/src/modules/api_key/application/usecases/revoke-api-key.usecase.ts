import { Injectable } from '@nestjs/common';

import { ApiKeyEntity } from '@modules/api_key/domain/entities/api-key.entity';
import { ApiKeyService } from '@modules/api_key/application/services/api-key.service';

@Injectable()
export class RevokeApiKeyUseCase {
  constructor(private readonly apiKeys: ApiKeyService) {}

  execute(id: string, businessId: string): Promise<ApiKeyEntity> {
    return this.apiKeys.revoke(id, businessId, new Date());
  }
}
