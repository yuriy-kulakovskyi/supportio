import { apiKeys } from '@drizzle/db/schema';
import {
  API_KEY_SCOPES,
  ApiKeyEntity,
} from '@modules/api_key/domain/entities/api-key.entity';
import type { ApiKeyScope } from '@modules/api_key/domain/entities/api-key.entity';

export type ApiKeyRow = typeof apiKeys.$inferSelect;

export function toEntity(row: ApiKeyRow): ApiKeyEntity {
  return new ApiKeyEntity(
    row.id,
    row.businessId,
    row.secretHash,
    toScopes(row.scopes),
    row.createdAt,
    row.lastUsedAt,
    row.revokedAt,
  );
}

export function toRow(apiKey: ApiKeyEntity): ApiKeyRow {
  return {
    id: apiKey.id,
    businessId: apiKey.businessId,
    secretHash: apiKey.secretHash,
    scopes: [...apiKey.scopes],
    createdAt: apiKey.createdAt,
    lastUsedAt: apiKey.lastUsedAt,
    revokedAt: apiKey.revokedAt,
  };
}

function toScopes(values: string[]): ApiKeyScope[] {
  if (values.some((value) => !isApiKeyScope(value))) {
    throw new Error('API key row contains an unknown scope.');
  }
  return values.filter(isApiKeyScope);
}

const apiKeyScopeSet: ReadonlySet<string> = new Set(API_KEY_SCOPES);

function isApiKeyScope(value: string): value is ApiKeyScope {
  return apiKeyScopeSet.has(value);
}
