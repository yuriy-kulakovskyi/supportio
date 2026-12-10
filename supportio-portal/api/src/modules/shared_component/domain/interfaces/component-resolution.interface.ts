// What the public widget gets. "unavailable" carries nothing else, so a
// caller can't tell an unknown id from a revoked component, a released
// number or a suspended business.
export type ComponentResolution =
  | { status: 'available'; number: string; label: string | null }
  | { status: 'unavailable' };
