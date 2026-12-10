const HOSTED_LOGIN_URL = 'https://login.alternativeauth.com';

// The hosted page for the project's alias. devMode sends the user back to the
// project's dev redirect URL instead of the production one. Both values are
// public (they are in the login link anyway), set at build time.
export function buildLoginUrl(
  alias: string = __ALT_AUTH_SOFTWARE_ALIAS__,
  devMode: boolean = __ALT_AUTH_DEV_MODE__,
): string | null {
  if (!alias) return null;
  const url = new URL(HOSTED_LOGIN_URL);
  url.searchParams.set('app', alias);
  if (devMode) url.searchParams.set('devMode', 'true');
  return url.href;
}

// Alt Auth returns to the project's redirect URL as configured there (the
// site root today), so a login_code on any path is the callback.
export function readLoginCode(
  location: Location = window.location,
): string | null {
  return new URLSearchParams(location.search).get('login_code');
}

export function isLoginCallback(location: Location = window.location): boolean {
  return (
    location.pathname === '/auth/callback' || readLoginCode(location) !== null
  );
}
