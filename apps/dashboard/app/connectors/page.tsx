'use client';

import { AuthGuard } from '@/components/AuthGuard';
import { Shell } from '@/components/Shell';
import { ConnectorStatusCard } from '@/components/ConnectorStatusCard';
import { Button } from '@/components/ui/Button';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { useState } from 'react';

export default function ConnectorsPage() {
  return (
    <AuthGuard>
      <ConnectorsContent />
    </AuthGuard>
  );
}

const CONNECTORS_LIST = [
  { name: 'Threads API', type: 'META KEYWORD SEARCH', status: 'RUNNING' as const, events: 1420, lastActive: '2s ago' },
  { name: 'X / Twitter Stream', type: 'FILTERED STREAM (V2)', status: 'RUNNING' as const, events: 890, lastActive: '5s ago' },
  { name: 'Bluesky Firehose', type: 'JETSTREAM WEBSOCKET', status: 'RUNNING' as const, events: 2150, lastActive: '1s ago' },
  { name: 'Facebook Crawler', type: 'CAMOUFOX STEALTH DOM', status: 'RUNNING' as const, events: 340, lastActive: '12s ago' },
  { name: 'ATS APIs (Greenhouse/Lever)', type: 'PUBLIC JSON ENDPOINTS', status: 'RUNNING' as const, events: 680, lastActive: '30s ago' },
  { name: 'Discord Gateway', type: 'WEBSOCKET COMMUNITY', status: 'RUNNING' as const, events: 510, lastActive: '8s ago' },
  { name: 'Mastodon SSE', type: 'FEDIVERSE STREAM', status: 'STOPPED' as const, events: 0, lastActive: 'Disabled' },
  { name: 'RSS/Atom Feeds', type: 'CONDITIONAL GET POLLER', status: 'RUNNING' as const, events: 190, lastActive: '1m ago' },
];

function ConnectorsContent() {
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = () => {
    setRefreshing(true);
    setTimeout(() => setRefreshing(false), 600);
  };

  return (
    <Shell
      title="Connector Runtimes"
      subtitle="Multi-platform telemetry adapters, stream parsers & rate-limit guards"
    >
      <div className="space-y-4">
        {/* Header Controls */}
        <div className="flex items-center justify-between bg-bg-surface p-3.5 rounded-card border border-border">
          <div>
            <h3 className="text-xs font-semibold uppercase text-fg-primary font-mono">Telemetry Runtimes (8 Configured)</h3>
            <p className="text-[11px] text-fg-muted font-mono">Isolated execution · Zero-LLM hot path · Transactional checkpoints</p>
          </div>

          <Button variant="secondary" size="sm" icon={<RefreshCw className={refreshing ? 'animate-spin' : ''} />} onClick={handleRefresh}>
            POLL HEALTH
          </Button>
        </div>

        {/* Security & Isolation Notice */}
        <div className="bg-bg-surface p-3 rounded-card border border-border flex items-center gap-2.5 text-[11px] font-mono text-fg-secondary">
          <ShieldCheck className="w-4 h-4 text-accent shrink-0" />
          <span>
            Strict SSRF host bounds, credential Keystore isolation, and bounded memory LRU caching enforced across all adapters.
          </span>
        </div>

        {/* Connectors Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          {CONNECTORS_LIST.map((c, i) => (
            <div key={c.name} className="animate-fade-slide-in" style={{ animationDelay: `${i * 30}ms` }}>
              <ConnectorStatusCard
                name={c.name}
                type={c.type}
                status={c.status}
                eventsProcessed={c.events}
                lastActive={c.lastActive}
              />
            </div>
          ))}
        </div>
      </div>
    </Shell>
  );
}
