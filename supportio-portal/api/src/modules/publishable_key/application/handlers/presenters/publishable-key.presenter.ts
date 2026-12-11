import { PublishableKeyEntity } from '@modules/publishable_key/domain/entities/publishable-key.entity';

// The key itself is included: it is public by design, and the business
// copies it into its site's code whenever it needs to.
export interface PublishableKeyDto {
  id: string;
  key: string;
  allowedOrigins: string[];
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export function toPublishableKeyDto(
  key: PublishableKeyEntity,
): PublishableKeyDto {
  return {
    id: key.id,
    key: key.key,
    allowedOrigins: key.allowedOrigins,
    createdAt: key.createdAt.toISOString(),
    lastUsedAt: key.lastUsedAt?.toISOString() ?? null,
    revokedAt: key.revokedAt?.toISOString() ?? null,
  };
}
