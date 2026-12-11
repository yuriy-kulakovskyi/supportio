// Production API; point `apiBase` elsewhere for development.
export const DEFAULT_API_BASE = 'https://app.supportio.com/api';

export const PUBLISHABLE_KEY_HEADER = 'X-Supportio-Key';

const PHONE_NUMBER_PATTERN = /^\+[1-9]\d{1,14}$/;

export interface ResolveOptions {
  // The business's publishable key (pk_live_…). Public by design; it works
  // only on the websites the business allowed for it.
  apiKey: string;
  // The component's public id (cmp_…), from the Supportio dashboard.
  componentId: string;
  apiBase?: string;
  signal?: AbortSignal;
}

export type Resolution =
  | { status: 'available'; number: string; label: string | null }
  // Nothing to show: the business is suspended, the component revoked or
  // its number released. Never carries a number.
  | { status: 'unavailable' }
  // The embed is set up wrong or the API could not be reached; `reason`
  // says which, for the developer's console, never for the visitor.
  | { status: 'error'; reason: string };

// Never throws, so a page can't break because of the embed.
export async function resolvePhoneNumber(
  options: ResolveOptions,
): Promise<Resolution> {
  let endpoint: URL;
  try {
    const base = new URL(options.apiBase ?? DEFAULT_API_BASE);
    if (base.protocol !== 'https:' && base.protocol !== 'http:') {
      return { status: 'error', reason: 'The API address must be http(s).' };
    }
    endpoint = new URL(
      `${base.pathname.replace(/\/+$/, '')}/public/components/${encodeURIComponent(options.componentId)}`,
      base.origin,
    );
  } catch {
    return { status: 'error', reason: 'The API address is not a URL.' };
  }

  let response: Response;
  try {
    response = await fetch(endpoint, {
      cache: 'no-store',
      credentials: 'omit',
      headers: {
        Accept: 'application/json',
        [PUBLISHABLE_KEY_HEADER]: options.apiKey,
      },
      signal: options.signal,
    });
  } catch {
    return { status: 'error', reason: 'Supportio could not be reached.' };
  }

  const payload = await readJson(response);
  if (!response.ok) {
    return {
      status: 'error',
      reason: detailOf(payload) ?? `Supportio answered ${response.status}.`,
    };
  }
  return toResolution(payload);
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch {
    return null;
  }
}

function detailOf(payload: unknown): string | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const detail = (payload as { detail?: unknown }).detail;
  return typeof detail === 'string' ? detail : null;
}

// Checked field by field: only a well-formed number ever becomes a link.
function toResolution(payload: unknown): Resolution {
  const invalid: Resolution = {
    status: 'error',
    reason: 'Supportio sent an unexpected answer.',
  };
  if (typeof payload !== 'object' || payload === null) return invalid;
  const { success, data } = payload as { success?: unknown; data?: unknown };
  if (success !== true || typeof data !== 'object' || data === null) {
    return invalid;
  }

  const fields = data as Record<string, unknown>;
  if (fields.status === 'unavailable') return { status: 'unavailable' };
  if (
    fields.status === 'available' &&
    typeof fields.number === 'string' &&
    PHONE_NUMBER_PATTERN.test(fields.number) &&
    (typeof fields.label === 'string' || fields.label === null)
  ) {
    return {
      status: 'available',
      number: fields.number,
      label: fields.label,
    };
  }
  return invalid;
}
