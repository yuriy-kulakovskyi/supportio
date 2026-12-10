import {
  ApiKeyService,
  CreatedApiKey,
} from '@modules/api_key/application/services/api-key.service';

export class RotateApiKeyUseCase {
  constructor(private readonly apiKeys: ApiKeyService) {}

  execute(id: string, businessId: string): Promise<CreatedApiKey> {
    return this.apiKeys.rotate(id, businessId);
  }
}
