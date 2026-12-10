import { ComponentResolution } from '@modules/shared_component/domain/interfaces/component-resolution.interface';

// Built field by field, so nothing internal (ids, business) can slip into a
// public response.
export type PublicComponentDto =
  | { status: 'available'; number: string; label: string | null }
  | { status: 'unavailable' };

export function toPublicComponentDto(
  resolution: ComponentResolution,
): PublicComponentDto {
  if (resolution.status === 'unavailable') return { status: 'unavailable' };
  return {
    status: 'available',
    number: resolution.number,
    label: resolution.label,
  };
}
