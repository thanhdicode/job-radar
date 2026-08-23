'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { Loader2 } from 'lucide-react';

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
      <div className="min-h-screen bg-bg-base flex items-center justify-center">
        <div className="flex items-center gap-3">
          <Loader2 className="w-4 h-4 animate-spin text-accent" />
          <span className="text-xs text-fg-muted font-mono">Authenticating…</span>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
