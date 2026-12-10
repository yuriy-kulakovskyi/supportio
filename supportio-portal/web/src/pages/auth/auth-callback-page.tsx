import { useEffect, useRef, useState } from 'react';

import { useSession } from '@entities/session/model/session-context';
import { readLoginCode } from '@shared/config/alt-auth';

interface AuthCallbackPageProps {
  // Called once the session exists, so the app can leave the callback.
  onSignedIn: () => void;
}

export function AuthCallbackPage({ onSignedIn }: AuthCallbackPageProps) {
  const { loginWithCode } = useSession();
  const started = useRef(false);
  // Read on the first render, before the effect removes it from the URL.
  const [loginCode] = useState(() => readLoginCode());
  const [error, setError] = useState<string | null>(() =>
    loginCode ? null : 'The sign-in response did not contain a login code.',
  );

  useEffect(() => {
    // Once: the code works only once, and StrictMode runs effects twice.
    if (started.current) return;
    started.current = true;

    // Out of the address bar and history at once, without re-rendering the
    // app: this page stays until the exchange has finished.
    window.history.replaceState({}, '', '/');

    if (!loginCode) return;

    loginWithCode(loginCode).then(onSignedIn, () => {
      setError('Sign-in failed. Please return to the portal and try again.');
    });
  }, [loginCode, loginWithCode, onSignedIn]);

  if (error) {
    return (
      <main>
        <h1>Sign-in failed</h1>
        <p role="alert">{error}</p>
        <a href="/">Return to the portal</a>
      </main>
    );
  }

  return (
    <main>
      <h1>Signing you in…</h1>
    </main>
  );
}
