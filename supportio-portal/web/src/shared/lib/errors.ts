import { PortalApiError } from '@shared/api/portal-api';

// The API's own message when it gave one (e.g. "Phone number already has an
// agent."), else the fallback.
export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof PortalApiError && error.status > 0 && error.message
    ? error.message
    : fallback;
}
