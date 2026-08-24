import { describe, it, expect, beforeEach } from 'vitest';
import { ExactDedupEngine, SystemClock, processOpportunity } from '@job-radar/core';
import { createLogger, createMetricsRegistry, createHotPathMetrics } from '@job-radar/observability';
import { FakeNotifier } from '../../src/modules/telegram/fake-notifier.js';
import { AtsClient } from '../../src/modules/connectors/ats/ats-client.js';
import { mapAtsJobToRawEvent, ATS_SOURCE_ID } from '../../src/modules/connectors/ats/ats-mapper.js';
import type { AtsJob, AtsCompany } from '../../src/modules/connectors/ats/ats-types.js';

const DEFAULT_WORKSPACE_ID = '00000000-0000-0000-0000-000000000001';
const registry = createMetricsRegistry();
const metrics = createHotPathMetrics(registry);
const dedup = new ExactDedupEngine();
const clock = new SystemClock();
const logger = createLogger({ level: 'silent' });
let notifier: FakeNotifier;

const mockRepo = {
  processIngestion: async (params: {
    workspaceId: string;
    observation: any;
    score: any;
    shouldNotify: boolean;
  }) => ({
    observationId: 'obs-ats-001',
    opportunityId: 'opp-ats-001',
    isNewObservation: true,
    notificationCreated: params.shouldNotify,
    notificationId: params.shouldNotify ? 'notif-ats-001' : null,
  }),
  updateNotificationResult: async () => {},
  markNotificationSending: async () => {},
};

beforeEach(() => {
  notifier = new FakeNotifier();
});

describe('ATS-E2E: ATS Connector Integration with FastScore and Process Pipeline', () => {
  it('maps Greenhouse job and processes through hot path with buyer intent', async () => {
    const company: AtsCompany = { slug: 'stripe', ats: 'greenhouse', name: 'Stripe' };
    const job: AtsJob = {
      title: 'Senior React Developer - Contract',
      url: 'https://boards.greenhouse.io/stripe/jobs/12345',
      location: 'Remote',
      description: 'Looking for a contractor to build custom dashboard widgets with React and TypeScript. Immediate start, competitive budget.',
      company,
    };

    const rawEvent = mapAtsJobToRawEvent(job, company);
    expect(rawEvent.connectorType).toBe('ats');
    expect(rawEvent.sourceId).toBe(ATS_SOURCE_ID);
    expect(rawEvent.content.canonicalUrl).toBe(job.url);

    const result = await processOpportunity(rawEvent, {
      repo: mockRepo as any,
      dedup,
      notifier,
      clock,
      metrics,
      workspaceId: DEFAULT_WORKSPACE_ID,
    });

    expect(result.outcome).toBe('CREATED_AND_ALERTED');
    expect(['HOT', 'CRITICAL', 'REVIEW']).toContain(result.score.band);
    expect(result.score.total).toBeGreaterThanOrEqual(55);
  });

  it('maps Lever job and processes successfully', async () => {
    const company: AtsCompany = { slug: 'netflix', ats: 'lever', name: 'Netflix' };
    const job: AtsJob = {
      title: 'Automation Tool Developer',
      url: 'https://jobs.lever.co/netflix/67890',
      location: 'Remote',
      description: 'Need automation developer to build Node.js internal scripts and API integrations.',
      company,
    };

    const rawEvent = mapAtsJobToRawEvent(job, company);
    const result = await processOpportunity(rawEvent, {
      repo: mockRepo as any,
      dedup,
      notifier,
      clock,
      metrics,
      workspaceId: DEFAULT_WORKSPACE_ID,
    });

    expect(result.score.suppressed).toBe(false);
    expect(result.opportunityId).toBe('opp-ats-001');
  });
});
