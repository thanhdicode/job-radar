'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Search, LayoutDashboard, Target, Radio, Sliders, MessageSquare, LineChart, Smartphone, Settings } from 'lucide-react';

interface CommandItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  shortcut?: string;
  action: () => void;
}

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, href: '/overview' },
  { id: 'leads', label: 'Leads', icon: Target, href: '/leads' },
  { id: 'sources', label: 'Sources', icon: Radio, href: '/sources' },
  { id: 'rules', label: 'Rules', icon: Sliders, href: '/rules' },
  { id: 'replies', label: 'Replies', icon: MessageSquare, href: '/replies' },
  { id: 'analytics', label: 'Analytics', icon: LineChart, href: '/analytics' },
  { id: 'devices', label: 'Devices', icon: Smartphone, href: '/devices' },
  { id: 'settings', label: 'Settings', icon: Settings, href: '/settings' },
];

export function CommandPalette() {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  const navCommands: CommandItem[] = NAV_ITEMS.map((item) => ({
    id: item.id,
    label: item.label,
    icon: <item.icon className="w-4 h-4 text-fg-muted" />,
    action: () => router.push(item.href),
  }));

  const filtered = query
    ? navCommands.filter((item) => item.label.toLowerCase().includes(query.toLowerCase()))
    : navCommands;

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      // Toggle with ⌘K / Ctrl+K
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setIsOpen((prev) => !prev);
        setQuery('');
        setSelectedIndex(0);
      }
      // Close with Escape
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
        setQuery('');
        setSelectedIndex(0);
      }
    },
    [isOpen],
  );

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  const executeItem = (item: CommandItem) => {
    item.action();
    setIsOpen(false);
    setQuery('');
    setSelectedIndex(0);
  };

  const handleListKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => Math.min(prev + 1, filtered.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => Math.max(prev - 1, 0));
    } else if (e.key === 'Enter' && filtered[selectedIndex]) {
      executeItem(filtered[selectedIndex]);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[15vh]">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-overlay backdrop-blur-sm" onClick={() => setIsOpen(false)} />

      {/* Palette */}
      <div className="relative w-full max-w-lg bg-bg-elevated/95 backdrop-blur-xl border border-border rounded-card shadow-modal overflow-hidden animate-fade-slide-in">
        {/* Search Input */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-border">
          <Search className="w-4 h-4 text-fg-muted shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={handleListKeyDown}
            placeholder="Navigate to…"
            className="flex-1 bg-transparent text-sm text-fg-primary placeholder-fg-faint focus:outline-none font-sans"
            autoFocus
          />
          <kbd className="px-1.5 py-0.5 bg-bg-base border border-border rounded-ui text-[10px] font-mono text-fg-muted">ESC</kbd>
        </div>

        {/* Results */}
        <div className="max-h-80 overflow-y-auto py-2">
          {filtered.length === 0 ? (
            <div className="px-4 py-8 text-center text-fg-muted text-xs">
              No results found.
            </div>
          ) : (
            filtered.map((item, index) => (
              <button
                key={item.id}
                type="button"
                onClick={() => executeItem(item)}
                className={`w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors duration-100 ${
                  index === selectedIndex ? 'bg-accent-muted' : 'hover:bg-bg-surface'
                }`}
              >
                <span className={`w-7 h-7 rounded-ui flex items-center justify-center ${
                  index === selectedIndex ? 'bg-accent/20' : 'bg-bg-surface border border-border'
                }`}>
                  {item.icon}
                </span>
                <span className={`text-sm ${index === selectedIndex ? 'text-accent-foreground font-medium' : 'text-fg-primary'}`}>
                  {item.label}
                </span>
              </button>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2 border-t border-border bg-bg-surface/50 flex items-center gap-4 text-[10px] font-mono text-fg-muted">
          <span className="flex items-center gap-1">
            <kbd className="px-1 py-0.5 bg-bg-base border border-border rounded-ui">↑↓</kbd>
            Navigate
          </span>
          <span className="flex items-center gap-1">
            <kbd className="px-1 py-0.5 bg-bg-base border border-border rounded-ui">↵</kbd>
            Select
          </span>
          <span className="flex items-center gap-1">
            <kbd className="px-1 py-0.5 bg-bg-base border border-border rounded-ui">esc</kbd>
            Close
          </span>
        </div>
      </div>
    </div>
  );
}
