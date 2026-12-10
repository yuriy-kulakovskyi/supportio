import { and, desc, eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { apiKeys } from '@drizzle/db/schema';
import { ApiKeyEntity } from '@modules/api_key/domain/entities/api-key.entity';
import {
  toEntity,
  toRow,
} from '@modules/api_key/infrastructure/db/mappers/api-key.mapper';
import { ApiKeyRepository } from '@modules/api_key/infrastructure/repositories/api-key.repository';

export class DrizzleApiKeyRepository extends ApiKeyRepository {
  constructor(private readonly db: NodePgDatabase) {
    super();
  }

  async findById(id: string, businessId: string): Promise<ApiKeyEntity | null> {
    const [row] = await this.db
      .select()
      .from(apiKeys)
      .where(and(eq(apiKeys.id, id), eq(apiKeys.businessId, businessId)))
      .limit(1);
    return row ? toEntity(row) : null;
  }

  async findBySecretHash(secretHash: string): Promise<ApiKeyEntity | null> {
    const [row] = await this.db
      .select()
      .from(apiKeys)
      .where(eq(apiKeys.secretHash, secretHash))
      .limit(1);
    return row ? toEntity(row) : null;
  }

  async findByBusiness(businessId: string): Promise<ApiKeyEntity[]> {
    const rows = await this.db
      .select()
      .from(apiKeys)
      .where(eq(apiKeys.businessId, businessId))
      .orderBy(desc(apiKeys.createdAt), desc(apiKeys.id));
    return rows.map(toEntity);
  }

  async save(apiKey: ApiKeyEntity): Promise<void> {
    await this.db
      .insert(apiKeys)
      .values(toRow(apiKey))
      .onConflictDoUpdate({ target: apiKeys.id, set: toRow(apiKey) });
  }
}
