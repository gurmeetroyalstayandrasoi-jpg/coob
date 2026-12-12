import { useCallback, useEffect, useState } from 'react';
import { getAuthStatus } from './api/client';
import { AdminDashboard } from './components/AdminDashboard';
import { DriverDashboard } from './components/DriverDashboard';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginScreen } from './components/LoginScreen';
import type { AuthStatusResponse, SessionRole } from './types/driver';

interface ActiveSession {
  token: string;
  role: SessionRole;
  driverId?: string;
}

function CabLoopPortal() {
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  // Session token kept strictly in React memory (never localStorage/sessionStorage)
  const [session, setSession] = useState<ActiveSession | null>(null);

  const loadAuthStatus = useCallback(async () => {
    setStatusError(null);
    try {
      const status = await getAuthStatus();
      setAuthStatus(status);
    } catch (err) {
      setStatusError(
        err instanceof Error ? err.message : 'Unable to reach CabLoop server.'
      );
    }
  }, []);

  useEffect(() => {
    void loadAuthStatus();
  }, [loadAuthStatus]);

  function handleSignOut() {
    setSession(null);
  }

  if (statusError) {
    return (
      <div className="min-h-screen bg-[#0A0D12] text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#121720] border border-white/10 rounded-3xl p-6 space-y-4 text-center">
          <h1 className="font-display text-xl font-bold text-white">
            Connection Error
          </h1>
          <p className="text-sm text-slate-400">{statusError}</p>
          <button
            type="button"
            onClick={() => void loadAuthStatus()}
            className="w-full min-h-[48px] rounded-2xl bg-amber-400 text-slate-950 font-bold text-sm"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!authStatus) {
    return (
      <div className="min-h-screen bg-[#0A0D12] text-slate-400 flex items-center justify-center text-sm">
        Initializing CabLoop...
      </div>
    );
  }

  if (!session) {
    return (
      <LoginScreen
        authStatus={authStatus}
        onAdminAuthenticated={(token) => setSession({ token, role: 'admin' })}
        onDriverAuthenticated={(token, driverId) =>
          setSession({ token, role: 'driver', driverId })
        }
        onRefreshAuthStatus={loadAuthStatus}
      />
    );
  }

  if (session.role === 'admin') {
    return <AdminDashboard token={session.token} onSignOut={handleSignOut} />;
  }

  return <DriverDashboard token={session.token} onSignOut={handleSignOut} />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <CabLoopPortal />
    </ErrorBoundary>
  );
}
