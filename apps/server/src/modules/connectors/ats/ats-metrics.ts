import { Counter, Gauge, type Metric, type Registry } from 'prom-client';

/**
 * Prometheus metrics for the ATS connector.
 *
 * Metric names follow the `jobradar_*` convention. All metrics are registered
 * against the shared registry passed in at construction time.
 */

export interface AtsMetrics {
  companiesPolled: Counter<string>;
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

export function createAtsMetrics(registry: Registry): AtsMetrics {
  const companiesPolled = getOrCreate(
    registry,
    'jobradar_ats_companies_polled_total',
    () =>
      new Counter({
        name: 'jobradar_ats_companies_polled_total',
        help: 'Total ATS companies polled',
        registers: [registry],
        labelNames: ['ats'],
      }),
  ) as Counter<string>;

  const jobsProcessed = getOrCreate(
    registry,
    'jobradar_ats_jobs_processed_total',
    () =>
      new Counter({
        name: 'jobradar_ats_jobs_processed_total',
        help: 'Total ATS jobs processed through the ingestion boundary',
        registers: [registry],
        labelNames: ['ats'],
      }),
  ) as Counter<string>;

  const jobsDuplicated = getOrCreate(
    registry,
    'jobradar_ats_jobs_duplicated_total',
    () =>
      new Counter({
        name: 'jobradar_ats_jobs_duplicated_total',
        help: 'Total ATS jobs deduplicated (already seen)',
        registers: [registry],
        labelNames: ['ats'],
      }),
  ) as Counter<string>;

  const errorsTotal = getOrCreate(
    registry,
    'jobradar_ats_errors_total',
    () =>
      new Counter({
        name: 'jobradar_ats_errors_total',
        help: 'Total ATS connector errors',
        registers: [registry],
        labelNames: ['ats', 'kind'],
      }),
  ) as Counter<string>;

  const lastPollTimestamp = getOrCreate(
    registry,
    'jobradar_ats_last_poll_timestamp_seconds',
    () =>
      new Gauge({
        name: 'jobradar_ats_last_poll_timestamp_seconds',
        help: 'Unix timestamp of the last successful ATS poll',
        registers: [registry],
      }),
  ) as Gauge<string>;

  const connectorState = getOrCreate(
    registry,
    'jobradar_ats_connector_state',
    () =>
      new Gauge({
        name: 'jobradar_ats_connector_state',
        help: 'ATS connector health state (disabled=0, starting=1, running=2, connecting=3, reconnecting=4, degraded=5, rate_limited=6, auth_required=7, failed=8, stopped=9)',
        registers: [registry],
      }),
  ) as Gauge<string>;

  return {
    companiesPolled,
    jobsProcessed,
    jobsDuplicated,
    errorsTotal,
    lastPollTimestamp,
    connectorState,
  };
}

export function setAtsStateGauge(metrics: AtsMetrics, state: string): void {
  metrics.connectorState.set(STATE_GAUGE_VALUES[state] ?? 8);
}
