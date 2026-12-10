import { sharedComponents } from '@drizzle/db/schema';
import { SharedComponentEntity } from '@modules/shared_component/domain/entities/shared-component.entity';
import { ComponentLabel } from '@modules/shared_component/domain/value_objects/component-label';
import { ComponentPublicId } from '@modules/shared_component/domain/value_objects/component-public-id';

export type SharedComponentRow = typeof sharedComponents.$inferSelect;

export function toEntity(row: SharedComponentRow): SharedComponentEntity {
  return new SharedComponentEntity(
    row.id,
    row.businessId,
    new ComponentPublicId(row.publicId),
    row.phoneNumberId,
    row.label === null ? null : new ComponentLabel(row.label),
    row.createdAt,
    row.updatedAt,
    row.revokedAt,
  );
}

export function toRow(component: SharedComponentEntity): SharedComponentRow {
  return {
    id: component.id,
    businessId: component.businessId,
    publicId: component.publicId,
    phoneNumberId: component.phoneNumberId,
    label: component.label,
    createdAt: component.createdAt,
    updatedAt: component.updatedAt,
    revokedAt: component.revokedAt,
  };
}
