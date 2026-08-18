'use client';

import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';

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
    <header className="topbar">
      <div className="topbar-title">{title}</div>
      <div className="topbar-right">
        {liveIndicator}
        <button type="button" className="btn btn-sm" onClick={handleLogout}>
          Logout
        </button>
      </div>
    </header>
  );
}
