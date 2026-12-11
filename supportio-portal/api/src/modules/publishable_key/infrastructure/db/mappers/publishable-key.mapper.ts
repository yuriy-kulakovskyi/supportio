import { publishableKeys } from '@drizzle/db/schema';
import { PublishableKeyEntity } from '@modules/publishable_key/domain/entities/publishable-key.entity';

export type PublishableKeyRow = typeof publishableKeys.$inferSelect;

export function toEntity(row: PublishableKeyRow): PublishableKeyEntity {
  return new PublishableKeyEntity(
    row.id,
    row.businessId,
    row.key,
    row.allowedOrigins,
    row.createdAt,
    row.lastUsedAt,
    row.revokedAt,
  );
}

export function toRow(key: PublishableKeyEntity): PublishableKeyRow {
  return {
    id: key.id,
    businessId: key.businessId,
    key: key.key,
    allowedOrigins: key.allowedOrigins,
    createdAt: key.createdAt,
    lastUsedAt: key.lastUsedAt,
    revokedAt: key.revokedAt,
  };
}
