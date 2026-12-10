import type { CookieOptions } from 'express';

// The Alt Auth session token. HttpOnly: page scripts never see it.
export const SESSION_COOKIE = 'supportio_session';

// The CSRF token, double-submitted: readable by the portal's own scripts,
// which echo it in CSRF_HEADER. Another site can neither read the cookie nor
// send the header without a CORS preflight the API never allows.
export const CSRF_COOKIE = 'supportio_csrf';
export const CSRF_HEADER = 'x-csrf-token';

export const SESSION_MAX_AGE_MS = 8 * 60 * 60 * 1000;

// Shared by setting and clearing: a cookie is cleared only with the same path.
// Secure outside production too would break plain-http dev servers in some
// browsers; production always runs with NODE_ENV=production.
export const SESSION_COOKIE_OPTIONS: CookieOptions = {
  path: '/',
  sameSite: 'strict',
  secure: process.env.NODE_ENV === 'production',
};
