import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { ToastProvider } from '@/components/ToastContext';
import { CommandPalette } from '@/components/CommandPalette';
import { ToastContainer } from '@/components/Toast';

export const metadata: Metadata = {
  title: 'Job Radar — Control Plane',
  description:
    'Job Radar control-plane dashboard. Read-only monitoring; never participates in the hot ingestion/alert path.',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ToastProvider>
          {children}
          <CommandPalette />
          <ToastContainer />
        </ToastProvider>
      </body>
    </html>
  );
}
