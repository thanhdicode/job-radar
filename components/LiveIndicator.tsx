'use client';

import { useSse } from '@/hooks/useSSE';
import type { SseConnectionState } from '@/hooks/useSSE';

const LABELS: Record<SseConnectionState, string> = {
  open: 'Live',
  connecting: 'Connecting…',
  closed: 'Disconnected',
};

/**
 * SSE connection indicator for the overview page. Reconnect logic lives in useSse.
 */
export function LiveIndicator() {
  const { state } = useSse('/api/events/stream');
  const dotClass =
    state === 'open' ? '' : state === 'connecting' ? 'connecting' : 'off';
  return (
    <span className="row" title={`SSE: ${state}`}>
      <span className={`live-dot ${dotClass}`} aria-hidden />
      <span className="muted" style={{ fontSize: 12.5 }}>
        {LABELS[state]}
      </span>
    </span>
  );
}
