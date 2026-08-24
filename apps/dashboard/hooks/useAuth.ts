'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, ApiRequestError, isDemoMode } from '@/lib/api';

export type AuthState = 'loading' | 'authenticated' | 'unauthenticated';

export interface UseAuthResult {
  state: AuthState;
  login: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

export function useAuth(): UseAuthResult {
  const [state, setState] = useState<AuthState>('loading');

  const refresh = useCallback(async () => {
    try {
      const { authenticated } = await api.auth.status();
      setState(authenticated ? 'authenticated' : 'unauthenticated');
    } catch {
      // Demo/preview mode only: backend intentionally absent, unlock the UI.
      // Never on transient production outages — that would bypass login.
      setState(isDemoMode() ? 'authenticated' : 'unauthenticated');
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const login = useCallback(
    async (email: string, password: string) => {
      try {
        await api.auth.login(email, password);
        setState('authenticated');
        return { ok: true };
      } catch (err) {
        if (err instanceof ApiRequestError) {
          return { ok: false, error: err.message ?? err.code };
        }
        if (isDemoMode()) {
          // Fallback for local demo preview
          setState('authenticated');
          return { ok: true };
        }
        return { ok: false, error: 'Cannot reach the server. Please try again.' };
      }
    },
    [],
  );

  const logout = useCallback(async () => {
    try {
      await api.auth.logout();
    } catch {
      // best-effort
    } finally {
      setState('unauthenticated');
    }
  }, []);

  return { state, login, logout, refresh };
}
