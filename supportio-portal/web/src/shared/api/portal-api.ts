import axios, { AxiosHeaders } from 'axios';
import type { AxiosRequestConfig } from 'axios';

import type {
  ApiKey,
  ApiKeyScope,
  AuthUser,
  BusinessProfile,
  CreatedApiKey,
  ErrorEnvelope,
  PhoneNumber,
  SharedComponent,
  SuccessEnvelope,
} from '@shared/api/portal-api.interfaces';

export type {
  Agent,
  AgentInput,
  AvailableNumber,
  Call,
  CallerProfile,
  CallSummary,
  KnowledgeDocument,
  KnowledgeDocumentInput,
  KnowledgeStatus,
  Page,
  PublishableKey,
  ResolvedCase,
  SyncStatus,
  ApiKey,
  ApiKeyScope,
  AuthUser,
  BusinessProfile,
  CreatedApiKey,
  PhoneNumber,
  SharedComponent,
} from '@shared/api/portal-api.interfaces';

export class PortalApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function exchangeLoginCode(loginCode: string): Promise<AuthUser> {
  const result = await request<{ user: AuthUser }>('/auth/login', {
    method: 'POST',
    data: JSON.stringify({ loginCode }),
  });
  return result.user;
}

export async function getCurrentUser(): Promise<AuthUser> {
  const result = await request<{ user: AuthUser }>('/auth/me');
  return result.user;
}

export async function logout(): Promise<void> {
  await request<{ loggedOut: true }>('/auth/logout', {
    method: 'POST',
    headers: { 'X-CSRF-Token': readCsrfCookie() },
  });
}

export function getBusiness(): Promise<BusinessProfile> {
  return request('/business/me');
}

export function updateBusinessName(name: string): Promise<BusinessProfile> {
  return request('/business/me/name', {
    method: 'PATCH',
    data: JSON.stringify({ name }),
  });
}

export function listPhoneNumbers(): Promise<PhoneNumber[]> {
  return request('/phone-numbers');
}

export function listApiKeys(): Promise<ApiKey[]> {
  return request('/api-keys');
}

export function createApiKey(scopes: ApiKeyScope[]): Promise<CreatedApiKey> {
  return request('/api-keys', {
    method: 'POST',
    data: JSON.stringify({ scopes }),
  });
}

export function revokeApiKey(id: string): Promise<ApiKey> {
  return request(`/api-keys/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function rotateApiKey(id: string): Promise<CreatedApiKey> {
  return request(`/api-keys/${encodeURIComponent(id)}/rotate`, {
    method: 'POST',
  });
}

export function listComponents(): Promise<SharedComponent[]> {
  return request('/components');
}

export function createComponent(input: {
  phoneNumberId: string;
  label?: string;
}): Promise<SharedComponent> {
  return request('/components', {
    method: 'POST',
    data: JSON.stringify(input),
  });
}

export function updateComponent(
  id: string,
  changes: { phoneNumberId?: string; label?: string | null },
): Promise<SharedComponent> {
  return request(`/components/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    data: JSON.stringify(changes),
  });
}

export function revokeComponent(id: string): Promise<SharedComponent> {
  return request(`/components/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

type PortalRequestOptions = Pick<AxiosRequestConfig, 'method'> & {
  data?: string;
  headers?: Record<string, string>;
};

export async function request<T>(
  path: string,
  init: PortalRequestOptions = {},
): Promise<T> {
  const headers = AxiosHeaders.from(init.headers);
  headers.set('Accept', 'application/json');
  if (init.data !== undefined) headers.set('Content-Type', 'application/json');
  const method = (init.method ?? 'GET').toString().toUpperCase();
  if (
    !['GET', 'HEAD', 'OPTIONS'].includes(method) &&
    path !== '/auth/login' &&
    !headers.has('X-CSRF-Token')
  ) {
    headers.set('X-CSRF-Token', readCsrfCookie());
  }

  try {
    const response = await axios.request<SuccessEnvelope<T>>({
      url: `/api${path}`,
      method,
      ...init,
      headers,
      withCredentials: true,
    });
    if (!isSuccessEnvelope<T>(response.data)) {
      throw new PortalApiError(response.status, 'Invalid portal response.');
    }
    return response.data.data;
  } catch (error) {
    if (error instanceof PortalApiError) throw error;
    if (axios.isAxiosError<ErrorEnvelope>(error)) {
      throw new PortalApiError(
        error.response?.status ?? 0,
        error.response?.data?.detail ?? 'The portal request failed.',
      );
    }
    throw error;
  }
}

function readCsrfCookie(): string {
  const cookie = document.cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('supportio_csrf='));
  if (!cookie) throw new PortalApiError(401, 'Your session has expired.');
  return cookie.slice('supportio_csrf='.length);
}

function isSuccessEnvelope<T>(value: unknown): value is SuccessEnvelope<T> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'success' in value &&
    value.success === true &&
    'data' in value
  );
}
