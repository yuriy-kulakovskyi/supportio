import { lazy, Suspense, useCallback, useState } from 'react';

import {
  SessionProvider,
  useSession,
} from '@features/auth/model/session-context';
import { AuthCallbackPage } from '@pages/auth/auth-callback-page';
import { LoginPage } from '@pages/auth/login-page';
import { isLoginCallback } from '@shared/config/alt-auth';
import { primaryButton } from '@shared/ui/button';
import { AlertIcon } from '@shared/ui/icons';
import { IconBadge, Spinner, StatusScreen } from '@shared/ui/status-screen';

// The signed-in portal is its own chunk: the sign-in screens stay small.
const PortalRoutes = lazy(() =>
  import('@app/portal-routes').then(({ PortalRoutes }) => ({
    default: PortalRoutes,
  })),
);

export function App() {
  return (
    <SessionProvider>
      <PortalApp />
    </SessionProvider>
  );
}

function PortalApp() {
  const { session } = useSession();
  // Decided once, on load: the callback page removes the code from the URL
  // itself and stays until the exchange has finished.
  const [inCallback, setInCallback] = useState(() => isLoginCallback());
  const leaveCallback = useCallback(() => setInCallback(false), []);

  if (inCallback) return <AuthCallbackPage onSignedIn={leaveCallback} />;
  if (session.status === 'loading') return <CheckingSession />;
  if (session.status === 'error') {
    return (
      <StatusScreen
        icon={
          <IconBadge tone="warning">
            <AlertIcon size={22} />
          </IconBadge>
        }
        title="We couldn’t connect"
      >
        <p className="mt-2 text-sm leading-6 text-muted" role="alert">
          {session.message}
        </p>
        <button
          className={`${primaryButton} mt-7 w-full`}
          onClick={() => window.location.reload()}
          type="button"
        >
          Try again
        </button>
        <p className="mt-4 text-xs text-muted">
          Your account and session have not been changed.
        </p>
      </StatusScreen>
    );
  }
  if (session.status === 'unauthenticated') return <LoginPage />;

  return (
    <Suspense fallback={<CheckingSession title="Loading your dashboard" />}>
      <PortalRoutes />
    </Suspense>
  );
}

function CheckingSession({ title = 'Checking your session' }) {
  return (
    <StatusScreen icon={<Spinner />} live title={title}>
      <p className="mt-2 text-sm text-muted">
        Connecting to your Supportio workspace…
      </p>
    </StatusScreen>
  );
}
