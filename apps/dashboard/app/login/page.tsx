'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { Loader2, Radar } from 'lucide-react';

export default function LoginPage() {
  const { state, login } = useAuth();
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // If already authenticated, skip the form.
  useEffect(() => {
    if (state === 'authenticated') router.replace('/overview');
  }, [state, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('Email and password are required.');
      return;
    }
    setSubmitting(true);
    const result = await login(email.trim(), password);
    setSubmitting(false);
    if (result.ok) {
      router.replace('/overview');
    } else {
      setError(result.error ?? 'Login failed.');
    }
  };

  if (state === 'loading') {
    return (
      <div className="min-h-screen bg-bg-base flex items-center justify-center">
        <div className="flex items-center gap-3">
          <Loader2 className="w-4 h-4 animate-spin text-accent" />
          <span className="text-xs text-fg-muted font-mono">Loading…</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg-base flex items-center justify-center p-4">
      <div className="bg-bg-surface border border-border rounded-card p-8 w-full max-w-sm shadow-glow-accent">
        {/* Brand */}
        <div className="flex items-center gap-3 mb-8">
          <div className="w-8 h-8 rounded-ui bg-accent text-accent-foreground flex items-center justify-center shadow-glow-accent">
            <Radar className="w-4 h-4" />
          </div>
          <div>
            <div className="text-sm font-semibold text-fg-primary">JobRadar</div>
            <div className="text-[10px] font-mono text-fg-muted uppercase">Control Plane</div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="email" className="block text-[11px] font-mono text-fg-muted uppercase tracking-wider mb-1.5">
              Email
            </label>
            <input
              id="email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={submitting}
              required
              autoFocus
              className="w-full bg-bg-base border border-border rounded-ui px-3 py-2 text-sm text-fg-primary placeholder-fg-faint focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/30 transition-colors font-mono"
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-[11px] font-mono text-fg-muted uppercase tracking-wider mb-1.5">
              Password
            </label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={submitting}
              required
              className="w-full bg-bg-base border border-border rounded-ui px-3 py-2 text-sm text-fg-primary placeholder-fg-faint focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/30 transition-colors font-mono"
            />
          </div>

          {error && (
            <div className="flex items-center gap-2 p-3 rounded-ui bg-status-error/10 border border-status-error/20 text-status-error text-xs font-mono">
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-9 bg-accent text-accent-foreground font-medium text-sm rounded-ui hover:bg-accent-hover active:scale-[0.98] transition-all duration-150 disabled:opacity-70 disabled:pointer-events-none"
          >
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>

          <p className="text-[11px] text-fg-muted text-center">
            Access is restricted. No open registration.
          </p>
        </form>
      </div>
    </div>
  );
}
