import { Counter, Gauge, type Metric, type Registry } from 'prom-client';

/**
 * Prometheus metrics for the Reddit connector (official OAuth API).
 */

export interface RedditMetrics {
  subredditsPolled: Counter<string>;
  postsProcessed: Counter<string>;
  postsDuplicated: Counter<string>;
  errorsTotal: Counter<string>;
  lastPollTimestamp: Gauge<string>;
  connectorState: Gauge<string>;
}

const STATE_GAUGE_VALUES: Record<string, number> = {
  DISABLED: 0,
  STARTING: 1,
  RUNNING: 2,
  CONNECTING: 3,
  RECONNECTING: 4,
  DEGRADED: 5,
  RATE_LIMITED: 6,
  AUTH_REQUIRED: 7,
  FAILED: 8,
  STOPPED: 9,
};

function getOrCreate<T extends Metric>(registry: Registry, name: string, make: () => T): T {
  const existing = registry.getSingleMetric(name);
  if (existing) return existing as T;
  return make();
}

export function createRedditMetrics(registry: Registry): RedditMetrics {
  const subredditsPolled = getOrCreate(
    registry,
    'jobradar_reddit_subreddits_polled_total',
    () =>
      new Counter({
        name: 'jobradar_reddit_subreddits_polled_total',
        help: 'Total subreddit polls',
        registers: [registry],
        labelNames: ['subreddit'],
      }),
  ) as Counter<string>;

  const postsProcessed = getOrCreate(
    registry,
    'jobradar_reddit_posts_processed_total',
    () =>
      new Counter({
        name: 'jobradar_reddit_posts_processed_total',
        help: 'Total Reddit posts processed through the ingestion boundary',
        registers: [registry],
        labelNames: ['subreddit'],
      }),
  ) as Counter<string>;

  const postsDuplicated = getOrCreate(
    registry,
    'jobradar_reddit_posts_duplicated_total',
    () =>
      new Counter({
        name: 'jobradar_reddit_posts_duplicated_total',
        help: 'Total Reddit posts deduplicated (already seen)',
        registers: [registry],
        labelNames: ['subreddit'],
      }),
  ) as Counter<string>;

  const errorsTotal = getOrCreate(
    registry,
    'jobradar_reddit_errors_total',
    () =>
      new Counter({
        name: 'jobradar_reddit_errors_total',
        help: 'Total Reddit connector errors',
        registers: [registry],
        labelNames: ['subreddit', 'kind'],
      }),
  ) as Counter<string>;

  const lastPollTimestamp = getOrCreate(
    registry,
    'jobradar_reddit_last_poll_timestamp_seconds',
    () =>
      new Gauge({
        name: 'jobradar_reddit_last_poll_timestamp_seconds',
        help: 'Unix timestamp of the last successful Reddit poll',
        registers: [registry],
      }),
  ) as Gauge<string>;

  const connectorState = getOrCreate(
    registry,
    'jobradar_reddit_connector_state',
    () =>
      new Gauge({
        name: 'jobradar_reddit_connector_state',
        help: 'Reddit connector health state (disabled=0, starting=1, running=2, connecting=3, reconnecting=4, degraded=5, rate_limited=6, auth_required=7, failed=8, stopped=9)',
        registers: [registry],
      }),
  ) as Gauge<string>;

  return {
    subredditsPolled,
    postsProcessed,
    postsDuplicated,
    errorsTotal,
    lastPollTimestamp,
    connectorState,
  };
}

export function setRedditStateGauge(metrics: RedditMetrics, state: string): void {
  metrics.connectorState.set(STATE_GAUGE_VALUES[state] ?? 8);
}
