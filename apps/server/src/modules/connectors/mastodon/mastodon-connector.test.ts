import { describe, it, expect } from 'vitest';
import { Registry } from 'prom-client';
import type { Logger } from '@job-radar/observability';
import type { StreamingCheckpointStore, StreamingCheckpoint } from '../shared/checkpoint-store.js';
import { MastodonConnector } from './mastodon-connector.js';
import { createMastodonMetrics } from './mastodon-metrics.js';
import type { ProcessDeps } from '@job-radar/core';

const noop = (): void => {};
const logger: Logger = {
  info: noop,
  warn: noop,
  error: noop,
  debug: noop,
  trace: noop,
  child: () => logger,
} as unknown as Logger;

class InMemoryCheckpointStore implements StreamingCheckpointStore {
  state: StreamingCheckpoint = {};
  async load(): Promise<StreamingCheckpoint> {
    return this.state;
  }
  async save(state: StreamingCheckpoint): Promise<void> {
    this.state = state;
  }
}

function openSseStream(): ReadableStream<Uint8Array> {
  // A stream that stays open and emits a keepalive so the idle watchdog stays happy.
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(':keepalive\n\n'));
    },
  });
}

function buildConnector(
  overrides: Partial<ConstructorParameters<typeof MastodonConnector>[0]> & {
    fetchImpl?: typeof fetch;
    streamingBaseUrlOverrides?: ReadonlyMap<string, string>;
  } = {},
) {
  const processDeps = {
    repo: {} as unknown as ProcessDeps['repo'],
    dedup: {} as unknown as ProcessDeps['dedup'],
    notifier: { send: async () => ({ status: 'SENT' as const, externalChatId: 'x', externalMessageId: 'y' }) },
    clock: { now: () => new Date(), hrtimeMs: () => Date.now() },
    metrics: undefined,
    workspaceId: '00000000-0000-0000-0000-000000000001',
  } as unknown as ProcessDeps;
  const metrics = createMastodonMetrics(new Registry());
  const checkpoint = new InMemoryCheckpointStore();
  const { fetchImpl, streamingBaseUrlOverrides, ...cfgOverrides } = overrides;
  const connector = new MastodonConnector(
    {
      sourceId: '00000000-0000-0000-0000-000000000032',
      instances: [
        { id: 'mastodon-a', baseUrl: 'https://mastodon.a', accessToken: 'token-a', streams: ['public'], enabled: true },
        { id: 'mastodon-b', baseUrl: 'https://mastodon.b', accessToken: 'token-b', streams: ['public'], enabled: true },
      ],
      connectTimeoutMs: 1000,
      idleTimeoutMs: 10000,
      reconnectMinMs: 10,
      reconnectMaxMs: 50,
      maxEventBytes: 1024 * 1024,
      includeReblogs: false,
      ...cfgOverrides,
    },
    {
      metrics,
      checkpoint,
      process: processDeps,
      logger,
      fetchImpl:
        fetchImpl ??
        (async (input: unknown) => {
          const url = String(input);
          if (url.includes('/api/v1/instance')) {
            const host = new URL(url).hostname;
            return new Response(
              JSON.stringify({ urls: { streaming_api: `https://${host}/api/v1/streaming` } }),
              { status: 200, headers: { 'content-type': 'application/json' } },
            );
          }
          return new Response(openSseStream(), {
            status: 200,
            headers: { 'content-type': 'text/event-stream' },
          });
        }),
      ...(streamingBaseUrlOverrides ? { streamingBaseUrlOverrides } : {}),
    },
  );
  return { connector, checkpoint, metrics };
}

describe('mastodon-connector', () => {
  it('starts all enabled instances and exposes aggregate health', async () => {
    const { connector } = buildConnector();
    await connector.start();
    expect(connector.getState()).toBe('RUNNING');
    const health = connector.health();
    expect(health.state).toBe('RUNNING');
    expect(health.instances).toHaveLength(2);
    await connector.stop('test');
  });

  it('marks instance AUTH_REQUIRED when discovery returns 401', async () => {
    const fetchImpl: typeof fetch = async () => new Response('Unauthorized', { status: 401 });
    const { connector } = buildConnector({
      instances: [
        { id: 'auth-fail', baseUrl: 'https://auth.fail', accessToken: 'x', streams: ['public'], enabled: true },
      ],
      fetchImpl,
    });
    await connector.start();
    expect(connector.health().state).toBe('FAILED');
    const instanceHealth = connector.health().instances?.[0];
    expect(instanceHealth).toMatchObject({ state: 'AUTH_REQUIRED' });
    await connector.stop('test');
  });
});
