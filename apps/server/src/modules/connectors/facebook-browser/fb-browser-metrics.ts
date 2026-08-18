import type { Registry } from 'prom-client';
import { Counter, Gauge, Histogram, register as defaultRegistry } from 'prom-client';

export interface FbBrowserMetrics {
  webhookRequestsTotal: Counter<string>;
  webhookErrorsTotal: Counter<string>;
  postsReceivedTotal: Counter<string>;
  postsIngestedTotal: Counter<string>;
  postsDuplicateTotal: Counter<string>;
  postsSuppressedTotal: Counter<string>;
  crawlTriggeredTotal: Counter;
  crawlDurationSeconds: Histogram;
  lastSuccessTimestamp: Gauge;
  lastErrorTimestamp: Gauge;
  connectorStateGauge: Gauge<string>;
}

export function createFbBrowserMetrics(registry: Registry = defaultRegistry): FbBrowserMetrics {
  const name = 'fb_browser';

  const webhookRequestsTotal = new Counter({
    name: `${name}_webhook_requests_total`,
    help: 'Total webhook requests received from the FB crawler',
    labelNames: ['source_id'],
    registers: [registry],
  });

  const webhookErrorsTotal = new Counter({
    name: `${name}_webhook_errors_total`,
    help: 'Total webhook validation/processing errors',
    labelNames: ['error_type'],
    registers: [registry],
  });

  const postsReceivedTotal = new Counter({
    name: `${name}_posts_received_total`,
    help: 'Total matched posts received from the FB crawler',
    labelNames: ['source_id'],
    registers: [registry],
  });

  const postsIngestedTotal = new Counter({
    name: `${name}_posts_ingested_total`,
    help: 'Posts that passed dedup and were ingested into the pipeline',
    labelNames: ['source_id'],
    registers: [registry],
  });

  const postsDuplicateTotal = new Counter({
    name: `${name}_posts_duplicate_total`,
    help: 'Posts rejected as duplicates',
    labelNames: ['source_id'],
    registers: [registry],
  });

  const postsSuppressedTotal = new Counter({
    name: `${name}_posts_suppressed_total`,
    help: 'Posts suppressed by candidate gate or scoring',
    labelNames: ['source_id'],
    registers: [registry],
  });

  const crawlTriggeredTotal = new Counter({
    name: `${name}_crawl_triggered_total`,
    help: 'Total crawl rounds triggered',
    registers: [registry],
  });

  const crawlDurationSeconds = new Histogram({
    name: `${name}_crawl_duration_seconds`,
    help: 'Crawl round duration in seconds',
    buckets: [10, 30, 60, 120, 300, 600, 1200, 1800],
    registers: [registry],
  });

  const lastSuccessTimestamp = new Gauge({
    name: `${name}_last_success_timestamp`,
    help: 'Unix timestamp of last successful webhook processing',
    registers: [registry],
  });

  const lastErrorTimestamp = new Gauge({
    name: `${name}_last_error_timestamp`,
    help: 'Unix timestamp of last webhook error',
    registers: [registry],
  });

  const connectorStateGauge = new Gauge({
    name: `${name}_connector_state`,
    help: 'Current connector state (0=STARTING, 1=RUNNING, 2=DEGRADED, 3=AUTH_REQUIRED, 4=RATE_LIMITED, 5=STOPPED)',
    labelNames: ['source_id'],
    registers: [registry],
  });

  return {
    webhookRequestsTotal,
    webhookErrorsTotal,
    postsReceivedTotal,
    postsIngestedTotal,
    postsDuplicateTotal,
    postsSuppressedTotal,
    crawlTriggeredTotal,
    crawlDurationSeconds,
    lastSuccessTimestamp,
    lastErrorTimestamp,
    connectorStateGauge,
  };
}

export function setFbBrowserStateGauge(
  metrics: FbBrowserMetrics,
  state: string,
  sourceId: string,
): void {
  const stateMap: Record<string, number> = {
    STARTING: 0,
    RUNNING: 1,
    DEGRADED: 2,
    AUTH_REQUIRED: 3,
    RATE_LIMITED: 4,
    STOPPED: 5,
  };
  metrics.connectorStateGauge.labels(sourceId).set(stateMap[state] ?? 0);
}
