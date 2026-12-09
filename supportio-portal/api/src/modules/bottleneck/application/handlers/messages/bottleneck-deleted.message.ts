import { BottleneckEntity } from '@modules/bottleneck/domain/entities/bottleneck.entity';

export const BOTTLENECK_DELETED = 'bottleneck.deleted';

// The engine deletes the case it learned, so its agents stop using it. An
// id it doesn't know is acknowledged and dropped.
export function toBottleneckDeletedPayload(
  bottleneck: BottleneckEntity,
): Record<string, unknown> {
  return {
    bottleneck_id: bottleneck.id,
    business_id: bottleneck.businessId,
    deleted_at: bottleneck.deletedAt?.toISOString() ?? null,
  };
}
