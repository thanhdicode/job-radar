'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';

/**
 * Root entry. Redirects to /overview when authenticated, otherwise /login.
 */
export default function RootPage() {
  const { state } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (state === 'authenticated') router.replace('/overview');
    else if (state === 'unauthenticated') router.replace('/login');
  }, [state, router]);

  return (
    <div className="center-screen">
      <div className="row">
        <span className="spinner" aria-hidden />
        <span className="muted">Loading Job Radar…</span>
      </div>
    </div>
  );
}
