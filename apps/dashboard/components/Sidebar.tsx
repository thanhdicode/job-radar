'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Radar,
  LayoutDashboard,
  LineChart,
  Target,
  Radio,
  Sliders,
  MessageSquare,
  Smartphone,
  Settings,
} from 'lucide-react';

interface NavItem {
  href: string;
  label: string;
  icon: typeof Radar;
}

const NAV: readonly NavItem[] = [
  { href: '/overview', label: 'Overview', icon: LayoutDashboard },
  { href: '/leads', label: 'Leads', icon: Target },
  { href: '/sources', label: 'Sources', icon: Radio },
  { href: '/rules', label: 'Rules', icon: Sliders },
  { href: '/replies', label: 'Replies', icon: MessageSquare },
  { href: '/analytics', label: 'Analytics', icon: LineChart },
  { href: '/devices', label: 'Devices', icon: Smartphone },
  { href: '/settings', label: 'Settings', icon: Settings },
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="w-60 border-r border-border bg-bg-base flex flex-col h-screen sticky top-0 select-none" aria-label="Primary">
      {/* Brand Header */}
      <div className="h-14 flex items-center px-5 gap-3 border-b border-border">
        <div className="w-6 h-6 rounded-ui bg-accent text-accent-foreground flex items-center justify-center font-bold text-xs shadow-glow-accent">
          R
        </div>
        <div className="flex items-baseline gap-1.5">
          <span className="font-semibold text-sm tracking-tight text-fg-primary">JobRadar</span>
          <span className="text-[10px] font-mono text-fg-muted uppercase">v1.1</span>
        </div>
      </div>

      {/* Nav links */}
      <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
        {NAV.map((item) => {
          const Icon = item.icon;
          const active =
            pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-ui text-xs transition-all duration-150 ease-out ${
                active
                  ? 'bg-accent-muted text-accent-foreground font-medium border-l-2 border-accent'
                  : 'text-fg-secondary hover:text-fg-primary hover:bg-bg-elevated hover:translate-x-0.5'
              }`}
              aria-current={active ? 'page' : undefined}
            >
              <Icon className={`w-4 h-4 ${active ? 'text-accent' : 'text-fg-muted'}`} />
              {item.label}
            </Link>
          );
        })}
      </nav>

      {/* Status Footer */}
      <div className="p-3 border-t border-border">
        <div className="bg-bg-surface rounded-card p-3 border border-border">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] font-medium text-fg-secondary">Radar Stream</span>
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-status-live opacity-40"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-status-live shadow-glow-live"></span>
            </span>
          </div>
          <div className="flex items-center justify-between text-[10px] font-mono text-fg-muted">
            <span>P50 &lt; 250ms</span>
            <span>8 Active</span>
          </div>
        </div>
      </div>
    </aside>
  );
}
