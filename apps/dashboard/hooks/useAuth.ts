'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, ApiRequestError } from '@/lib/api';

export type AuthState = 'loading' | 'authenticated' | 'unauthenticated';

export interface UseAuthResult {
  state: AuthState;
  login: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

/**
 * Checks /api/auth/status on mount and exposes login/logout actions.
 * The session cookie is HTTP-only and managed entirely by the server; this
 * hook never touches credential material beyond the login form payload.
 */
export function useAuth(): UseAuthResult {
  const [state, setState] = useState<AuthState>('loading');

  const refresh = useCallback(async () => {
    try {
      const { authenticated } = await api.auth.status();
      setState(authenticated ? 'authenticated' : 'unauthenticated');
    } catch {
      setState('unauthenticated');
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
        return { ok: false, error: 'Login failed' };
      }
    },
    [],
  );

  const logout = useCallback(async () => {
    try {
      await api.auth.logout();
    } catch {
      // best-effort; clear client state regardless
    } finally {
      setState('unauthenticated');
    }
  }, []);

  return { state, login, logout, refresh };
}
