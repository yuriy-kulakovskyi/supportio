import { Injectable } from '@nestjs/common';

import { ApiKeyService } from '@modules/api_key/application/services/api-key.service';
import {
  ApiKeyEntity,
  ApiKeyScope,
} from '@modules/api_key/domain/entities/api-key.entity';
import {
  ApiKeyScopeMissingError,
  InvalidApiKeyError,
} from '@modules/api_key/domain/errors/api-key.errors';

export interface AuthenticateApiKeyCommand {
  secret: string;
  scope: ApiKeyScope;
}

// Lets a business's own server call the portal API with a key instead of a
// login session. Never used for public or browser routes.
@Injectable()
export class AuthenticateApiKeyUseCase {
  constructor(private readonly apiKeys: ApiKeyService) {}

  async execute(command: AuthenticateApiKeyCommand): Promise<ApiKeyEntity> {
    const apiKey = await this.apiKeys.findBySecret(command.secret);
    if (!apiKey || apiKey.isRevoked) throw new InvalidApiKeyError();
    if (!apiKey.hasScope(command.scope)) throw new ApiKeyScopeMissingError();

    apiKey.markUsed(new Date());
    await this.apiKeys.save(apiKey);
    return apiKey;
  }
}
