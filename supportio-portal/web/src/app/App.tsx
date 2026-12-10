import { useCallback, useState } from 'react';

import {
  SessionProvider,
  useSession,
} from '@entities/session/model/session-context';
import { AuthCallbackPage } from '@pages/auth/auth-callback-page';
import { LoginPage } from '@pages/auth/login-page';
import { isLoginCallback } from '@shared/config/alt-auth';

export function App() {
  return (
    <SessionProvider>
      <PortalApp />
    </SessionProvider>
  );
}

function PortalApp() {
  const { session, logout } = useSession();
  // Decided once, on load: the callback page removes the code from the URL
  // itself and stays until the exchange has finished.
  const [inCallback, setInCallback] = useState(() => isLoginCallback());
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const leaveCallback = useCallback(() => setInCallback(false), []);

  if (inCallback) return <AuthCallbackPage onSignedIn={leaveCallback} />;
  if (session.status === 'loading') {
    return (
      <main>
        <h1>Loading portal…</h1>
      </main>
    );
  }
  if (session.status === 'error') {
    return (
      <main>
        <h1>Supportio Portal</h1>
        <p role="alert">{session.message}</p>
        <button onClick={() => window.location.reload()}>Retry</button>
      </main>
    );
  }
  if (session.status === 'unauthenticated') return <LoginPage />;

  const handleLogout = async () => {
    setLogoutError(null);
    try {
      await logout();
    } catch {
      setLogoutError('Could not sign out. Please try again.');
    }
  };

  return (
    <main>
      <h1>Supportio Portal</h1>
      <p>Signed in as {session.user.email}</p>
      {logoutError && <p role="alert">{logoutError}</p>}
      <button onClick={() => void handleLogout()}>Sign out</button>
    </main>
  );
}
