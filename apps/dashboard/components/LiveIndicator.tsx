'use client';

import { useSse } from '@/hooks/useSSE';
import type { SseConnectionState } from '@/hooks/useSSE';

const LABELS: Record<SseConnectionState, string> = {
  open: 'LIVE',
  connecting: 'CONNECTING',
  closed: 'OFFLINE',
};

export function LiveIndicator() {
  const { state } = useSse('/api/events/stream');

  const dotClass =
    state === 'open'
      ? 'bg-status-live shadow-glow-live'
      : state === 'connecting'
      ? 'bg-status-warning animate-pulse'
      : 'bg-fg-faint';

  const labelColor =
    state === 'open'
      ? 'text-status-live'
      : state === 'connecting'
      ? 'text-status-warning'
      : 'text-fg-muted';

  return (
    <div className="flex items-center gap-2 px-2.5 py-1 rounded-ui bg-bg-surface border border-border" title={`SSE Stream: ${state}`}>
      <span className="relative flex h-1.5 w-1.5">
        {state === 'open' && (
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-status-live opacity-40" />
        )}
        <span className={`relative inline-flex rounded-full h-1.5 w-1.5 ${dotClass}`} />
      </span>
      <span className={`text-[10px] font-mono tracking-wider font-semibold ${labelColor}`}>{LABELS[state]}</span>
    </div>
  );
}
