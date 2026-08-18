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
    <div className="app-shell">
      <Sidebar />
      <TopBar title={title} liveIndicator={liveIndicator} />
      <main className="main">
        <div className="page-header">
          <div>
            <div className="page-title">{title}</div>
            {subtitle ? <div className="page-subtitle">{subtitle}</div> : null}
          </div>
        </div>
        {children}
      </main>
    </div>
  );
}
