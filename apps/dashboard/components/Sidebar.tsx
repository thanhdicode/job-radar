'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

interface NavItem {
  href: string;
  label: string;
  icon: string;
}

const NAV: readonly NavItem[] = [
  { href: '/overview', label: 'Overview', icon: '◎' },
  { href: '/leads', label: 'Leads', icon: '☰' },
  { href: '/sources', label: 'Sources', icon: '⇄' },
  { href: '/rules', label: 'Rules', icon: '⚙' },
  { href: '/replies', label: 'Replies', icon: '✉' },
  { href: '/analytics', label: 'Analytics', icon: '▤' },
  { href: '/devices', label: 'Devices', icon: '▢' },
  { href: '/settings', label: 'Settings', icon: '✦' },
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <nav className="sidebar" aria-label="Primary">
      <div className="sidebar-brand">
        <span className="logo" aria-hidden>JR</span>
        <span>Job Radar</span>
      </div>
      {NAV.map((item) => {
        const active =
          pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`nav-link${active ? ' active' : ''}`}
            aria-current={active ? 'page' : undefined}
          >
            <span className="icon" aria-hidden>{item.icon}</span>
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
