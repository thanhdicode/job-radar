import { Counter, Gauge, type Metric, type Registry } from 'prom-client';

/**
 * Prometheus metrics for the JobSpy connector.
 */

export interface JobSpyMetrics {
  searchesTotal: Counter<string>;
  jobsProcessed: Counter<string>;
  jobsDuplicated: Counter<string>;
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

export function createJobSpyMetrics(registry: Registry): JobSpyMetrics {
  const searchesTotal = getOrCreate(
    registry,
    'jobradar_jobspy_searches_total',
    () =>
      new Counter({
        name: 'jobradar_jobspy_searches_total',
        help: 'Total JobSpy search cycles executed',
        registers: [registry],
        labelNames: ['site'],
      }),
  ) as Counter<string>;

  const jobsProcessed = getOrCreate(
    registry,
    'jobradar_jobspy_jobs_processed_total',
    () =>
      new Counter({
        name: 'jobradar_jobspy_jobs_processed_total',
        help: 'Total JobSpy jobs processed through the ingestion boundary',
        registers: [registry],
        labelNames: ['site'],
      }),
  ) as Counter<string>;

  const jobsDuplicated = getOrCreate(
    registry,
    'jobradar_jobspy_jobs_duplicated_total',
    () =>
      new Counter({
        name: 'jobradar_jobspy_jobs_duplicated_total',
        help: 'Total JobSpy jobs deduplicated (already seen)',
        registers: [registry],
        labelNames: ['site'],
      }),
  ) as Counter<string>;

  const errorsTotal = getOrCreate(
    registry,
    'jobradar_jobspy_errors_total',
    () =>
      new Counter({
        name: 'jobradar_jobspy_errors_total',
        help: 'Total JobSpy connector errors',
        registers: [registry],
        labelNames: ['kind'],
      }),
  ) as Counter<string>;

  const lastPollTimestamp = getOrCreate(
    registry,
    'jobradar_jobspy_last_poll_timestamp_seconds',
    () =>
      new Gauge({
        name: 'jobradar_jobspy_last_poll_timestamp_seconds',
        help: 'Unix timestamp of the last successful JobSpy poll',
        registers: [registry],
      }),
  ) as Gauge<string>;

  const connectorState = getOrCreate(
    registry,
    'jobradar_jobspy_connector_state',
    () =>
      new Gauge({
        name: 'jobradar_jobspy_connector_state',
        help: 'JobSpy connector health state (disabled=0, starting=1, running=2, connecting=3, reconnecting=4, degraded=5, rate_limited=6, auth_required=7, failed=8, stopped=9)',
        registers: [registry],
      }),
  ) as Gauge<string>;

  return {
    searchesTotal,
    jobsProcessed,
    jobsDuplicated,
    errorsTotal,
    lastPollTimestamp,
    connectorState,
  };
}

export function setJobSpyStateGauge(metrics: JobSpyMetrics, state: string): void {
  metrics.connectorState.set(STATE_GAUGE_VALUES[state] ?? 8);
}
