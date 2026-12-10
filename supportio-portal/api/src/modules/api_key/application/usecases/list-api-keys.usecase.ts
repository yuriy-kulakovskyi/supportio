import { ApiKeyEntity } from '@modules/api_key/domain/entities/api-key.entity';
import { ApiKeyService } from '@modules/api_key/application/services/api-key.service';

export class ListApiKeysUseCase {
  constructor(private readonly apiKeys: ApiKeyService) {}

  execute(businessId: string): Promise<ApiKeyEntity[]> {
    return this.apiKeys.findByBusiness(businessId);
  }
}
