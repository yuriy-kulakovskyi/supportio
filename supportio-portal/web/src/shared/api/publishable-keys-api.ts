import { request } from '@shared/api/portal-api';
import type { PublishableKey } from '@shared/api/portal-api.interfaces';

const id = (value: string) => encodeURIComponent(value);

export function listPublishableKeys(): Promise<PublishableKey[]> {
  return request('/publishable-keys');
}

export function createPublishableKey(
  allowedOrigins: string[],
): Promise<PublishableKey> {
  return request('/publishable-keys', {
    method: 'POST',
    data: JSON.stringify({ allowedOrigins }),
  });
}

export function updatePublishableKeyOrigins(
  keyId: string,
  allowedOrigins: string[],
): Promise<PublishableKey> {
  return request(`/publishable-keys/${id(keyId)}`, {
    method: 'PATCH',
    data: JSON.stringify({ allowedOrigins }),
  });
}

export function revokePublishableKey(keyId: string): Promise<PublishableKey> {
  return request(`/publishable-keys/${id(keyId)}`, { method: 'DELETE' });
}
