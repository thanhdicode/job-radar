'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';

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
      <div className="center-screen">
        <div className="row">
          <span className="spinner" aria-hidden />
          <span className="muted">Loading…</span>
        </div>
      </div>
    );
  }

  return (
    <div className="center-screen">
      <div className="card login-card">
        <div className="sidebar-brand" style={{ marginBottom: 18 }}>
          <span className="logo" aria-hidden>JR</span>
          <span>Job Radar — Control Plane</span>
        </div>

        <form className="form" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={submitting}
              required
              autoFocus
            />
          </div>

          <div className="field">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={submitting}
              required
            />
          </div>

          {error ? <div className="alert-error">{error}</div> : null}

          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>

          <p className="faint" style={{ fontSize: 12, marginTop: 6 }}>
            Access is restricted. No open registration.
          </p>
        </form>
      </div>
    </div>
  );
}
