import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { ReactNode } from 'react';

import {
  AuthUser,
  exchangeLoginCode,
  getCurrentUser,
  logout as logoutFromPortal,
  PortalApiError,
} from '@shared/api/portal-api';
import { isLoginCallback } from '@shared/config/alt-auth';

type SessionState =
  | { status: 'loading'; user: null }
  | { status: 'unauthenticated'; user: null }
  | { status: 'authenticated'; user: AuthUser }
  | { status: 'error'; user: null; message: string };

interface SessionContextValue {
  session: SessionState;
  loginWithCode: (loginCode: string) => Promise<void>;
  logout: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  // The callback signs in by itself; asking for the session first would
  // only get a 401.
  const [skipSessionCheck] = useState(() => isLoginCallback());
  const [session, setSession] = useState<SessionState>(() =>
    skipSessionCheck
      ? { status: 'unauthenticated', user: null }
      : { status: 'loading', user: null },
  );

  useEffect(() => {
    if (skipSessionCheck) return;

    let active = true;
    void getCurrentUser()
      .then((user) => {
        if (active) setSession({ status: 'authenticated', user });
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof PortalApiError && error.status === 401) {
          setSession({ status: 'unauthenticated', user: null });
          return;
        }
        setSession({
          status: 'error',
          user: null,
          message: 'Could not connect to the portal. Please try again.',
        });
      });

    return () => {
      active = false;
    };
  }, [skipSessionCheck]);

  const loginWithCode = useCallback(async (loginCode: string) => {
    const user = await exchangeLoginCode(loginCode);
    setSession({ status: 'authenticated', user });
  }, []);

  const logout = useCallback(async () => {
    await logoutFromPortal();
    setSession({ status: 'unauthenticated', user: null });
  }, []);

  const value = useMemo(
    () => ({ session, loginWithCode, logout }),
    [session, loginWithCode, logout],
  );

  return (
    <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
  );
}

export function useSession(): SessionContextValue {
  const value = useContext(SessionContext);
  if (!value)
    throw new Error('useSession must be used within SessionProvider.');
  return value;
}
