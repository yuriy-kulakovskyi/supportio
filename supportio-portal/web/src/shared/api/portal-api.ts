export interface AuthUser {
  user_id: string;
  email: string;
  first_name: string;
  last_name: string;
  role: string;
  picture: string;
  external_id: string;
}

interface SuccessEnvelope<T> {
  success: true;
  data: T;
}

interface ErrorEnvelope {
  success: false;
  statusCode: number;
  detail: string;
  title: string;
}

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
    body: JSON.stringify({ loginCode }),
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

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body !== undefined) headers.set('Content-Type', 'application/json');

  const response = await fetch(`/api${path}`, {
    ...init,
    credentials: 'include',
    headers,
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as Partial<ErrorEnvelope>;
    throw new PortalApiError(
      response.status,
      error.detail ?? 'The portal request failed.',
    );
  }

  if (!isSuccessEnvelope<T>(payload)) {
    throw new PortalApiError(response.status, 'Invalid portal response.');
  }
  return payload.data;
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
