import { ApiKeyEntity } from '@modules/api_key/domain/entities/api-key.entity';
import { CreatedApiKey } from '@modules/api_key/application/services/api-key.service';

export interface ApiKeyDto {
  id: string;
  scopes: readonly string[];
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export interface CreatedApiKeyDto extends ApiKeyDto {
  secret: string;
}

export function toApiKeyDto(apiKey: ApiKeyEntity): ApiKeyDto {
  return {
    id: apiKey.id,
    scopes: apiKey.scopes,
    createdAt: apiKey.createdAt.toISOString(),
    lastUsedAt: apiKey.lastUsedAt?.toISOString() ?? null,
    revokedAt: apiKey.revokedAt?.toISOString() ?? null,
  };
}

export function toCreatedApiKeyDto(created: CreatedApiKey): CreatedApiKeyDto {
  return { ...toApiKeyDto(created.apiKey), secret: created.secret };
}
