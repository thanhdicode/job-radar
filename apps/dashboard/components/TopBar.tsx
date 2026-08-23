'use client';

import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { LogOut } from 'lucide-react';

interface TopBarProps {
  title: string;
  /** Optional live indicator element rendered on the right side. */
  liveIndicator?: React.ReactNode;
}

export function TopBar({ title, liveIndicator }: TopBarProps) {
  const { logout } = useAuth();
  const router = useRouter();

  const handleLogout = async () => {
    await logout();
    router.replace('/login');
  };

  return (
    <header className="h-14 border-b border-border bg-bg-base/80 backdrop-blur-xl px-6 flex items-center justify-between sticky top-0 z-20">
      <div className="flex items-center gap-3">
        <h2 className="text-sm font-semibold text-fg-primary tracking-tight">{title}</h2>
      </div>
      <div className="flex items-center gap-4">
        {liveIndicator}
        <div className="h-3.5 w-px bg-border" />
        <div className="flex items-center gap-2">
          <div className="w-5 h-5 rounded-full bg-accent-muted border border-accent/30 flex items-center justify-center text-[10px] font-mono text-accent-foreground">
            A
          </div>
          <span className="text-xs text-fg-secondary font-medium">Admin</span>
        </div>
        <button
          type="button"
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-ui text-xs text-fg-muted hover:text-status-error hover:bg-status-error/10 border border-border hover:border-status-error/30 transition-all duration-150 ease-out"
          onClick={handleLogout}
        >
          <LogOut className="w-3 h-3" />
          <span>Exit</span>
        </button>
      </div>
    </header>
  );
}
