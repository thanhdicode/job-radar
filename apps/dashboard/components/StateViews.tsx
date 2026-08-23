'use client';

import type { ReactNode } from 'react';
import { Loader2, AlertCircle, Inbox, Search } from 'lucide-react';

export function Loading({ label = 'Loading telemetry…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center p-16 gap-3 text-fg-secondary">
      <Loader2 className="w-4 h-4 animate-spin text-accent" />
      <span className="text-xs font-mono tracking-tight">{label}</span>
    </div>
  );
}

/** Shimmer skeleton that matches content shape */
export function SkeletonCard({ lines = 3 }: { lines?: number }) {
  return (
    <div className="bg-bg-surface rounded-card border border-border p-4 space-y-3">
      <div className="h-3 w-24 rounded-pill shimmer" />
      <div className="h-7 w-32 rounded-ui shimmer" />
      <div className="space-y-2">
        {Array.from({ length: lines }).map((_, i) => (
          <div key={i} className="h-2.5 rounded-pill shimmer" style={{ width: `${70 + i * 10}%` }} />
        ))}
      </div>
    </div>
  );
}

export function SkeletonGrid({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
      {Array.from({ length: count }).map((_, i) => (
        <SkeletonCard key={i} />
      ))}
    </div>
  );
}

export function SkeletonTable({ rows = 5 }: { rows?: number }) {
  return (
    <div className="bg-bg-surface rounded-card border border-border overflow-hidden">
      <div className="h-10 border-b border-border bg-bg-elevated/50 shimmer" />
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-12 border-b border-border/50 flex items-center px-4 gap-4">
          <div className="h-3 w-20 rounded-pill shimmer" />
          <div className="h-3 w-32 rounded-pill shimmer" />
          <div className="h-3 w-16 rounded-pill shimmer" />
          <div className="h-3 w-24 rounded-pill shimmer" />
        </div>
      ))}
    </div>
  );
}

export function ErrorBanner({ message }: { message: string }) {
  return (
    <div className="flex items-center gap-3 p-3.5 rounded-ui bg-status-error/10 border border-status-error/20 text-fg-primary text-xs mb-6 font-mono">
      <AlertCircle className="w-4 h-4 shrink-0 text-status-error" />
      <span>{message}</span>
    </div>
  );
}

export function EmptyState({ message, action }: { message: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center p-16 text-fg-muted text-center rounded-card border border-dashed border-border bg-bg-surface my-6">
      <div className="w-10 h-10 rounded-card bg-bg-elevated border border-border flex items-center justify-center mb-3">
        <Search className="w-4 h-4 text-fg-muted" />
      </div>
      <p className="text-xs font-medium text-fg-secondary mb-3">{message}</p>
      {action}
    </div>
  );
}

export function PageState({
  loading,
  error,
  empty,
  children,
}: {
  loading: boolean;
  error: string | null;
  empty?: boolean;
  children: ReactNode;
}) {
  if (loading) return <Loading />;
  if (error) return <ErrorBanner message={error} />;
  if (empty) return <EmptyState message="No signals observed." />;
  return <>{children}</>;
}
