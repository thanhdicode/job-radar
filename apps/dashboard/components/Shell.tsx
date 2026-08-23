'use client';

import type { ReactNode } from 'react';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

interface ShellProps {
  title: string;
  subtitle?: string;
  liveIndicator?: React.ReactNode;
  children: ReactNode;
}

/**
 * Authenticated app chrome: sidebar + topbar + main content area.
 */
export function Shell({ title, subtitle, liveIndicator, children }: ShellProps) {
  return (
    <div className="min-h-screen bg-bg-base flex text-fg-secondary">
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <TopBar title={title} liveIndicator={liveIndicator} />
        <main className="flex-1 p-6 md:p-8 max-w-7xl w-full mx-auto overflow-y-auto relative z-10">
          {subtitle ? (
            <div className="mb-6 pb-4 border-b border-border flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
              <div>
                <h1 className="text-lg font-bold text-fg-primary tracking-tight">{title}</h1>
                <p className="text-xs text-fg-muted mt-0.5">{subtitle}</p>
              </div>
            </div>
          ) : null}
          {children}
        </main>
      </div>
    </div>
  );
}
