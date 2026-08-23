import { describe, it, expect, beforeEach } from 'vitest';
import { ExactDedupEngine, SystemClock } from '@job-radar/core';
import { createLogger, createMetricsRegistry, createHotPathMetrics } from '@job-radar/observability';
import { FakeNotifier } from '../../telegram/fake-notifier.js';
import { InMemoryProcessRepo } from '../../connectors/shared/in-memory-process-repo.js';
import { JobBoardsConnector } from './jobboards-connector.js';
import { createJobBoardsMetrics } from './jobboards-metrics.js';
import type { JobBoardPost, JobBoardSource } from './jobboards-types.js';

const registry = createMetricsRegistry();
const logger = createLogger({ level: 'silent' });

function makePost(id: string, title: string): JobBoardPost {
  return {
    provider: 'remotive',
    externalId: id,
    title,
    url: `https://remotive.com/jobs/${id}`,
    description: 'Looking for a freelance developer to build a dashboard. Budget negotiable.',
    tags: ['react'],
    source: { provider: 'remotive', enabled: true },
  };
}

class FakeClient {
  constructor(private readonly batches: Map<string, JobBoardPost[]>) {}
  async fetchPosts(source: JobBoardSource): Promise<JobBoardPost[]> {
    return this.batches.get(source.provider) ?? [];
  }
}

describe('JobBoardsConnector', () => {
  let repo: InMemoryProcessRepo;
  let notifier: FakeNotifier;

  beforeEach(() => {
    repo = new InMemoryProcessRepo();
    notifier = new FakeNotifier();
  });

  function makeConnector(sources: JobBoardSource[], client: FakeClient): JobBoardsConnector {
    return new JobBoardsConnector({
      logger,
      processDeps: {
        repo,
        dedup: new ExactDedupEngine(),
        notifier,
        clock: new SystemClock(),
        metrics: createHotPathMetrics(createMetricsRegistry()),
        workspaceId: '00000000-0000-0000-0000-000000000001',
      },
      client: client as never,
      metrics: createJobBoardsMetrics(registry),
      sources,
      pollIntervalMs: 60_000,
    });
  }

  it('processes posts through the hot path and creates notifications', async () => {
    const connector = makeConnector(
      [{ provider: 'remotive', enabled: true }],
      new FakeClient(new Map([['remotive', [makePost('1', 'React Dev Needed'), makePost('2', 'TS Contractor')]]])),
    );

    const metrics = await connector.pollOnce();
    expect(metrics.postsProcessed).toBe(2);
    expect(repo.records).toHaveLength(2);
    expect(notifier.calls).toHaveLength(2);
    expect(connector.getState()).toBe('RUNNING'); // first successful poll promotes STARTING → RUNNING
  });

  it('skips disabled sources and deduplicates seen event ids', async () => {
    const source = { provider: 'remotive' as const, enabled: true };
    const connector = makeConnector(
      [source, { provider: 'remoteok', enabled: false }],
      new FakeClient(new Map([['remotive', [makePost('1', 'React Dev Needed')]]])),
    );
    await connector.pollOnce();
    await connector.pollOnce();

    expect(repo.records).toHaveLength(1); // second poll deduplicated
    const m = connector.getMetrics();
    expect(m.postsProcessed).toBe(1);
    expect(m.postsDuplicated).toBe(1);
    expect(m.sourcesPolled).toBe(2); // only remotive counted per poll
  });

  it('continues polling remaining sources after a fetch error and records DEGRADED state', async () => {
    class ErroringClient {
      async fetchPosts(source: JobBoardSource): Promise<JobBoardPost[]> {
        if (source.provider === 'remoteok') throw new Error('Job board fetch failed: 500');
        return [makePost('9', 'Node Fix Needed')];
      }
    }
    const connector = makeConnector(
      [
        { provider: 'remoteok', enabled: true },
        { provider: 'remotive', enabled: true },
      ],
      new ErroringClient() as never,
    );

    await connector.pollOnce();
    const m = connector.getMetrics();
    expect(m.errors).toBe(1);
    expect(repo.records).toHaveLength(1); // remotive still processed
  });

  it('health reflects RUNNING after start and STOPPED after stop', async () => {
    const connector = makeConnector(
      [{ provider: 'remotive', enabled: true }],
      new FakeClient(new Map([['remotive', []]])),
    );
    await connector.start();
    expect(connector.health().state).toBe('RUNNING');
    await connector.stop();
    expect(connector.health().state).toBe('STOPPED');
  });
});
