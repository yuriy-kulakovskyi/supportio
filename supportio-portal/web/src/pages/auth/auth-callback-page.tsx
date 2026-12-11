import { useEffect, useRef, useState } from 'react';

import { useSession } from '@features/auth/model/session-context';
import { readLoginCode } from '@shared/config/alt-auth';
import { primaryButton } from '@shared/ui/button';
import { AlertIcon } from '@shared/ui/icons';
import { IconBadge, Spinner, StatusScreen } from '@shared/ui/status-screen';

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
      <StatusScreen
        icon={
          <IconBadge tone="danger">
            <AlertIcon size={22} />
          </IconBadge>
        }
        title="Sign-in failed"
      >
        <p className="mt-2 text-sm leading-6 text-muted" role="alert">
          {error}
        </p>
        <a className={`${primaryButton} mt-7 w-full`} href="/">
          Return to the portal
        </a>
      </StatusScreen>
    );
  }

  return (
    <StatusScreen icon={<Spinner />} live title="Signing you in">
      <p className="mt-2 text-sm text-muted">
        Securing your connection to Supportio…
      </p>
    </StatusScreen>
  );
}
