import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Registry } from 'prom-client';
import type { Logger } from '@job-radar/observability';
import { JetstreamClient } from './bluesky-jetstream-client.js';
import { createBlueskyMetrics } from './bluesky-metrics.js';
import { MutableCursorProvider } from '../shared/checkpoint-store.js';

const noop = (): void => {};
const logger: Logger = {
  info: noop,
  warn: noop,
  error: noop,
  debug: noop,
  trace: noop,
  child: () => logger,
} as unknown as Logger;

class FakeWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  readyState = FakeWebSocket.OPEN;
  url = '';
  onopen: ((ev?: Event) => void) | null = null;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onclose: ((ev: CloseEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  private closed = false;

  constructor(url: string | URL) {
    this.url = String(url);
    setTimeout(() => this.onopen?.(), 0);
  }

  send(): void {}

  close(code = 1000, reason = ''): void {
    if (this.closed) return;
    this.closed = true;
    this.readyState = FakeWebSocket.CLOSED;
    setTimeout(() => this.onclose?.({ code, reason, wasClean: true } as CloseEvent), 0);
  }

  pushMessage(text: string): void {
    this.onmessage?.({ data: text } as MessageEvent);
  }

  simulateError(): void {
    this.onerror?.();
  }
}

function buildClient(
  overrides: Partial<ConstructorParameters<typeof JetstreamClient>[0]> = {},
): {
  client: JetstreamClient;
  cursor: MutableCursorProvider;
  messages: { text: string; endpointId: string }[];
} {
  const cursor = new MutableCursorProvider();
  const messages: { text: string; endpointId: string }[] = [];
  const metrics = createBlueskyMetrics(new Registry());
  const client = new JetstreamClient(
    {
      urls: ['wss://jetstream.test/subscribe'],
      maxEventBytes: 1024 * 1024,
      connectTimeoutMs: 1000,
      idleTimeoutMs: 10000,
      reconnectMinMs: 10,
      reconnectMaxMs: 100,
      cursorOverlapUs: 1000,
      ...overrides,
    },
    {
      metrics,
      logger,
      cursor,
      webSocketImpl: FakeWebSocket as unknown as typeof WebSocket,
    },
  );
  client.onMessage = (msg) => messages.push(msg);
  return { client, cursor, messages };
}

describe('bluesky-jetstream-client', () => {
  let originalWs: unknown;
  beforeEach(() => {
    originalWs = (globalThis as { WebSocket?: unknown }).WebSocket;
    (globalThis as { WebSocket?: unknown }).WebSocket = FakeWebSocket as unknown as typeof WebSocket;
  });
  afterEach(() => {
    (globalThis as { WebSocket?: unknown }).WebSocket = originalWs;
  });

  it('connects with wantedCollections and cursor overlap', async () => {
    const { client, cursor } = buildClient();
    cursor.set(1_000_000_000_000);
    await client.start();
    expect(client.currentEndpointId).toBe('jetstream.test');
    const url = (client as unknown as { ws: { url: string } }).ws.url;
    expect(url).toContain('wantedCollections=app.bsky.feed.post');
    expect(url).toContain('cursor=');
    await client.stop('test');
  });

  it('delivers parsed messages and lets the consumer update the cursor', async () => {
    const { client, cursor, messages } = buildClient();
    client.onMessage = (msg) => {
      messages.push(msg);
      // The connector would parse the event and advance the cursor; simulate that here.
      const parsed = JSON.parse(msg.text) as { time_us: number };
      cursor.set(parsed.time_us);
    };
    await client.start();
    const payload = JSON.stringify({
      did: 'did:plc:abc',
      time_us: 1700000000000000,
      kind: 'commit',
      commit: {
        rev: 'x',
        operation: 'create',
        collection: 'app.bsky.feed.post',
        rkey: 'rkey-1',
        record: { $type: 'app.bsky.feed.post', text: 'hello', createdAt: '2024-11-14T10:00:00Z' },
      },
    });
    (client as unknown as { ws: FakeWebSocket }).ws.pushMessage(payload);
    await new Promise((r) => setTimeout(r, 10));
    expect(messages.length).toBe(1);
    expect(messages[0]!.text).toBe(payload);
    expect(cursor.get()).toBe(1700000000000000);
    await client.stop('test');
  });

  it('reconnects on idle timeout', async () => {
    const { client } = buildClient({
      connectTimeoutMs: 50,
      idleTimeoutMs: 20,
      reconnectMinMs: 1,
      reconnectMaxMs: 5,
    });
    await client.start();
    await new Promise((r) => setTimeout(r, 15));
    const ws1 = (client as unknown as { ws: FakeWebSocket }).ws;
    // Let the idle watchdog close the socket and the reconnect loop open a new one.
    await new Promise((r) => setTimeout(r, 150));
    const ws2 = (client as unknown as { ws: FakeWebSocket }).ws;
    expect(ws2).not.toBe(ws1);
    await client.stop('test');
  });
});
