import { SharedComponentEntity } from '@modules/shared_component/domain/entities/shared-component.entity';

// The number itself is not here: the dashboard has it from the number list,
// and the widget gets it only from the public resolver.
export interface SharedComponentDto {
  id: string;
  publicId: string;
  phoneNumberId: string;
  label: string | null;
  createdAt: string;
  updatedAt: string;
  revokedAt: string | null;
}

export function toSharedComponentDto(
  component: SharedComponentEntity,
): SharedComponentDto {
  return {
    id: component.id,
    publicId: component.publicId,
    phoneNumberId: component.phoneNumberId,
    label: component.label,
    createdAt: component.createdAt.toISOString(),
    updatedAt: component.updatedAt.toISOString(),
    revokedAt: component.revokedAt?.toISOString() ?? null,
  };
}
