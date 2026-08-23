import { Counter, Gauge, type Metric, type Registry } from 'prom-client';

/**
 * Prometheus metrics for the job board connector.
 * Metric names follow the `jobradar_*` convention and register against the
 * shared registry (get-or-create so hot-reload/tests stay safe).
 */

export interface JobBoardsMetrics {
  sourcesPolled: Counter<string>;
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

export function createJobBoardsMetrics(registry: Registry): JobBoardsMetrics {
  const sourcesPolled = getOrCreate(
    registry,
    'jobradar_jobboards_sources_polled_total',
    () =>
      new Counter({
        name: 'jobradar_jobboards_sources_polled_total',
        help: 'Total job board sources polled',
        registers: [registry],
        labelNames: ['provider'],
      }),
  ) as Counter<string>;

  const postsProcessed = getOrCreate(
    registry,
    'jobradar_jobboards_posts_processed_total',
    () =>
      new Counter({
        name: 'jobradar_jobboards_posts_processed_total',
        help: 'Total job board posts processed through the ingestion boundary',
        registers: [registry],
        labelNames: ['provider'],
      }),
  ) as Counter<string>;

  const postsDuplicated = getOrCreate(
    registry,
    'jobradar_jobboards_posts_duplicated_total',
    () =>
      new Counter({
        name: 'jobradar_jobboards_posts_duplicated_total',
        help: 'Total job board posts deduplicated (already seen)',
        registers: [registry],
        labelNames: ['provider'],
      }),
  ) as Counter<string>;

  const errorsTotal = getOrCreate(
    registry,
    'jobradar_jobboards_errors_total',
    () =>
      new Counter({
        name: 'jobradar_jobboards_errors_total',
        help: 'Total job board connector errors',
        registers: [registry],
        labelNames: ['provider', 'kind'],
      }),
  ) as Counter<string>;

  const lastPollTimestamp = getOrCreate(
    registry,
    'jobradar_jobboards_last_poll_timestamp_seconds',
    () =>
      new Gauge({
        name: 'jobradar_jobboards_last_poll_timestamp_seconds',
        help: 'Unix timestamp of the last successful job board poll',
        registers: [registry],
      }),
  ) as Gauge<string>;

  const connectorState = getOrCreate(
    registry,
    'jobradar_jobboards_connector_state',
    () =>
      new Gauge({
        name: 'jobradar_jobboards_connector_state',
        help: 'Job boards connector health state (disabled=0, starting=1, running=2, connecting=3, reconnecting=4, degraded=5, rate_limited=6, auth_required=7, failed=8, stopped=9)',
        registers: [registry],
      }),
  ) as Gauge<string>;

  return {
    sourcesPolled,
    postsProcessed,
    postsDuplicated,
    errorsTotal,
    lastPollTimestamp,
    connectorState,
  };
}

export function setJobBoardsStateGauge(metrics: JobBoardsMetrics, state: string): void {
  metrics.connectorState.set(STATE_GAUGE_VALUES[state] ?? 8);
}
