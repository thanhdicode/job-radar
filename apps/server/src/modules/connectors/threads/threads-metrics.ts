import { Counter, Gauge, Histogram, type Metric, type Registry } from 'prom-client';

/**
 * Prometheus metrics for the Threads connector.
 *
 * Metric names follow the existing `jobradar_*` convention. Labels use stable
 * query ids (never raw query text) to keep cardinality bounded.
 *
 * Creation is idempotent: if a metric is already registered on the registry
 * (e.g. the runtime is re-created in tests), the existing instance is reused.
 */
export interface ThreadsMetrics {
  queryDuration: Histogram<string>;
  requestsTotal: Counter<string>;
  requestErrorsTotal: Counter<string>;
  resultsTotal: Counter<string>;
  resultsIngestedTotal: Counter<string>;
  rateLimitsTotal: Counter<string>;
  lastSuccessTimestamp: Gauge<string>;
  detectionDelaySeconds: Histogram<string>;
  connectorState: Gauge<string>;
}

const QUERY_DURATION_BUCKETS = [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10];
const DETECTION_DELAY_BUCKETS = [1, 5, 15, 30, 60, 120, 300, 600, 1800, 3600];

function getOrCreate<T extends Metric>(registry: Registry, name: string, make: () => T): T {
  const existing = registry.getSingleMetric(name);
  if (existing) return existing as T;
  return make();
}

export function createThreadsMetrics(registry: Registry): ThreadsMetrics {
  const queryDuration = getOrCreate(
    registry,
    'jobradar_threads_query_duration_seconds',
    () =>
      new Histogram({
        name: 'jobradar_threads_query_duration_seconds',
        help: 'Threads keyword search query duration',
        registers: [registry],
        labelNames: ['query_id'],
        buckets: QUERY_DURATION_BUCKETS,
      }),
  ) as Histogram<string>;

  const requestsTotal = getOrCreate(
    registry,
    'jobradar_threads_requests_total',
    () =>
      new Counter({
        name: 'jobradar_threads_requests_total',
        help: 'Total Threads API requests made',
        registers: [registry],
        labelNames: ['query_id'],
      }),
  ) as Counter<string>;

  const requestErrorsTotal = getOrCreate(
    registry,
    'jobradar_threads_request_errors_total',
    () =>
      new Counter({
        name: 'jobradar_threads_request_errors_total',
        help: 'Total Threads API request errors',
        registers: [registry],
        labelNames: ['category'],
      }),
  ) as Counter<string>;

  const resultsTotal = getOrCreate(
    registry,
    'jobradar_threads_results_total',
    () =>
      new Counter({
        name: 'jobradar_threads_results_total',
        help: 'Total Threads posts returned by the API',
        registers: [registry],
        labelNames: ['query_id'],
      }),
  ) as Counter<string>;

  const resultsIngestedTotal = getOrCreate(
    registry,
    'jobradar_threads_results_ingested_total',
    () =>
      new Counter({
        name: 'jobradar_threads_results_ingested_total',
        help: 'Total Threads posts sent through the ingestion boundary',
        registers: [registry],
        labelNames: ['query_id'],
      }),
  ) as Counter<string>;

  const rateLimitsTotal = getOrCreate(
    registry,
    'jobradar_threads_rate_limits_total',
    () =>
      new Counter({
        name: 'jobradar_threads_rate_limits_total',
        help: 'Total Threads API rate-limit (429) responses',
        registers: [registry],
      }),
  ) as Counter<string>;

  const lastSuccessTimestamp = getOrCreate(
    registry,
    'jobradar_threads_last_success_timestamp_seconds',
    () =>
      new Gauge({
        name: 'jobradar_threads_last_success_timestamp_seconds',
        help: 'Unix timestamp of the last successful Threads API response',
        registers: [registry],
      }),
  ) as Gauge<string>;

  const detectionDelaySeconds = getOrCreate(
    registry,
    'jobradar_threads_detection_delay_seconds',
    () =>
      new Histogram({
        name: 'jobradar_threads_detection_delay_seconds',
        help: 'Detection delay: detectedAt - publishedAt for Threads posts',
        registers: [registry],
        buckets: DETECTION_DELAY_BUCKETS,
      }),
  ) as Histogram<string>;

  const connectorState = getOrCreate(
    registry,
    'jobradar_threads_connector_state',
    () =>
      new Gauge({
        name: 'jobradar_threads_connector_state',
        help: 'Threads connector health state (disabled=0, starting=1, running=2, degraded=3, rate_limited=4, auth_required=5, failed=6, stopped=7)',
        registers: [registry],
      }),
  ) as Gauge<string>;

  return {
    queryDuration,
    requestsTotal,
    requestErrorsTotal,
    resultsTotal,
    resultsIngestedTotal,
    rateLimitsTotal,
    lastSuccessTimestamp,
    detectionDelaySeconds,
    connectorState,
  };
}

const STATE_GAUGE_VALUES: Record<string, number> = {
  DISABLED: 0,
  STARTING: 1,
  RUNNING: 2,
  DEGRADED: 3,
  RATE_LIMITED: 4,
  AUTH_REQUIRED: 5,
  FAILED: 6,
  STOPPED: 7,
};

export function setConnectorStateGauge(metrics: ThreadsMetrics, state: string): void {
  const value = STATE_GAUGE_VALUES[state] ?? 7;
  metrics.connectorState.set(value);
}
