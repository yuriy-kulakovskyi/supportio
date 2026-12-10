import { buildLoginUrl } from '@shared/config/alt-auth';

export function LoginPage() {
  const loginUrl = buildLoginUrl();

  return (
    <main>
      <h1>Supportio Portal</h1>
      <p>Sign in to manage your business phone support.</p>
      {loginUrl ? (
        <a href={loginUrl}>Continue with Alternative Auth</a>
      ) : (
        <p role="alert">
          Sign-in is not configured. Set ALT_AUTH_SOFTWARE_ALIAS in the web
          build environment.
        </p>
      )}
    </main>
  );
}
