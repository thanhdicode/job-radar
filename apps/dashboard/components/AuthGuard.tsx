'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { useAuth } from '@/hooks/useAuth';

interface AuthGuardProps {
  children: ReactNode;
}

/**
 * Wraps authenticated pages. Redirects to /login when the session is missing.
 * While auth status is being resolved, a minimal loading state is shown so we
 * never flash protected content to an unauthenticated viewer.
 */
export function AuthGuard({ children }: AuthGuardProps) {
  const { state } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (state === 'unauthenticated') {
      router.replace('/login');
    }
  }, [state, router]);

  if (state === 'loading' || state === 'unauthenticated') {
    return (
      <div className="center-screen">
        <div className="row">
          <span className="spinner" aria-hidden />
          <span className="muted">Authenticating…</span>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
