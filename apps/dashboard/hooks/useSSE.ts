'use client';

import { useEffect, useRef, useState } from 'react';

export type SseConnectionState = 'connecting' | 'open' | 'closed';

export interface SseEvent {
  event: string;
  data: string;
}

export interface UseSseResult {
  state: SseConnectionState;
  lastEvent: SseEvent | null;
}

/**
 * Connects to the /api/events/stream SSE endpoint with automatic reconnect.
 *
 * The dashboard only consumes live control-plane signals here; it never writes
 * into the ingestion/alert path. Reconnect uses a bounded exponential backoff
 * so a disconnected server cannot thrash the client.
 */
export function useSse(url: string): UseSseResult {
  const [state, setState] = useState<SseConnectionState>('connecting');
  const [lastEvent, setLastEvent] = useState<SseEvent | null>(null);
  const attemptRef = useRef(0);

  useEffect(() => {
    let es: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let closed = false;

    const connect = () => {
      if (closed) return;
      setState('connecting');
      es = new EventSource(url, { withCredentials: true });

      es.onopen = () => {
        attemptRef.current = 0;
        setState('open');
      };

      es.onerror = () => {
        setState('closed');
        es?.close();
        es = null;
        if (closed) return;
        const attempt = Math.min(attemptRef.current, 6);
        const delay = Math.min(1000 * 2 ** attempt, 30000);
        attemptRef.current += 1;
        reconnectTimer = setTimeout(connect, delay);
      };

      es.onmessage = (ev) => {
        setLastEvent({ event: 'message', data: ev.data });
      };

      // Named events (e.g. "ping") also surface as lastEvent for UI indicators.
      const namedHandler = (name: string) => (ev: MessageEvent) => {
        setLastEvent({ event: name, data: ev.data });
      };
      es.addEventListener('ping', namedHandler('ping'));
    };

    connect();

    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      es?.close();
      es = null;
    };
  }, [url]);

  return { state, lastEvent };
}
