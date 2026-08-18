import { Counter, Gauge, Histogram, type Metric, type Registry } from 'prom-client';

/**
 * Prometheus metrics for the Mastodon streaming connector.
 *
 * Labels use stable, administrator-configured `instance_id`; never usernames,
 * status IDs, hashtags or post content.
 */
export interface MastodonMetrics {
  connections: Gauge<string>;
  reconnectsTotal: Counter<string>;
  eventsTotal: Counter<string>;
  candidatesTotal: Counter<string>;
  ingestedTotal: Counter<string>;
  invalidEventsTotal: Counter<string>;
  authErrorsTotal: Counter<string>;
  rateLimitsTotal: Counter<string>;
  connectionErrorsTotal: Counter<string>;
  eventLagSeconds: Histogram<string>;
  lastEventTimestamp: Gauge<string>;
  connectorState: Gauge<string>;
}

const EVENT_LAG_BUCKETS = [1, 5, 15, 30, 60, 120, 300, 600, 1800, 3600];

function getOrCreate<T extends Metric>(registry: Registry, name: string, make: () => T): T {
  const existing = registry.getSingleMetric(name);
  if (existing) return existing as T;
  return make();
}

export function createMastodonMetrics(registry: Registry): MastodonMetrics {
  const connections = getOrCreate(
    registry,
    'jobradar_mastodon_connections',
    () =>
      new Gauge({
        name: 'jobradar_mastodon_connections',
        help: 'Whether each Mastodon instance stream is connected (1) or not (0)',
        registers: [registry],
        labelNames: ['instance_id'],
      }),
  ) as Gauge<string>;

  const reconnectsTotal = getOrCreate(
    registry,
    'jobradar_mastodon_reconnects_total',
    () =>
      new Counter({
        name: 'jobradar_mastodon_reconnects_total',
        help: 'Total Mastodon streaming reconnects',
        registers: [registry],
        labelNames: ['instance_id', 'reason'],
      }),
  ) as Counter<string>;

  const eventsTotal = getOrCreate(
    registry,
    'jobradar_mastodon_events_total',
    () =>
      new Counter({
        name: 'jobradar_mastodon_events_total',
        help: 'Total Mastodon streaming events received',
        registers: [registry],
        labelNames: ['instance_id', 'stream'],
      }),
  ) as Counter<string>;

  const candidatesTotal = getOrCreate(
    registry,
    'jobradar_mastodon_candidates_total',
    () =>
      new Counter({
        name: 'jobradar_mastodon_candidates_total',
        help: 'Total Mastodon statuses passing CandidateGate',
        registers: [registry],
        labelNames: ['instance_id'],
      }),
  ) as Counter<string>;

  const ingestedTotal = getOrCreate(
    registry,
    'jobradar_mastodon_ingested_total',
    () =>
      new Counter({
        name: 'jobradar_mastodon_ingested_total',
        help: 'Total Mastodon statuses sent through the ingestion boundary',
        registers: [registry],
        labelNames: ['instance_id'],
      }),
  ) as Counter<string>;

  const invalidEventsTotal = getOrCreate(
    registry,
    'jobradar_mastodon_invalid_events_total',
    () =>
      new Counter({
        name: 'jobradar_mastodon_invalid_events_total',
        help: 'Total Mastodon events rejected by schema validation',
        registers: [registry],
        labelNames: ['instance_id'],
      }),
  ) as Counter<string>;

  const authErrorsTotal = getOrCreate(
    registry,
    'jobradar_mastodon_auth_errors_total',
    () =>
      new Counter({
        name: 'jobradar_mastodon_auth_errors_total',
        help: 'Total Mastodon authentication/permission errors',
        registers: [registry],
        labelNames: ['instance_id'],
      }),
  ) as Counter<string>;

  const rateLimitsTotal = getOrCreate(
    registry,
    'jobradar_mastodon_rate_limits_total',
    () =>
      new Counter({
        name: 'jobradar_mastodon_rate_limits_total',
        help: 'Total Mastodon rate-limit (429) responses',
        registers: [registry],
        labelNames: ['instance_id'],
      }),
  ) as Counter<string>;

  const connectionErrorsTotal = getOrCreate(
    registry,
    'jobradar_mastodon_connection_errors_total',
    () =>
      new Counter({
        name: 'jobradar_mastodon_connection_errors_total',
        help: 'Total Mastodon streaming connection errors',
        registers: [registry],
        labelNames: ['instance_id', 'category'],
      }),
  ) as Counter<string>;

  const eventLagSeconds = getOrCreate(
    registry,
    'jobradar_mastodon_event_lag_seconds',
    () =>
      new Histogram({
        name: 'jobradar_mastodon_event_lag_seconds',
        help: 'Mastodon event lag: detectedAt - createdAt',
        registers: [registry],
        labelNames: ['instance_id'],
        buckets: EVENT_LAG_BUCKETS,
      }),
  ) as Histogram<string>;

  const lastEventTimestamp = getOrCreate(
    registry,
    'jobradar_mastodon_last_event_timestamp_seconds',
    () =>
      new Gauge({
        name: 'jobradar_mastodon_last_event_timestamp_seconds',
        help: 'Unix timestamp of the last received Mastodon event',
        registers: [registry],
        labelNames: ['instance_id'],
      }),
  ) as Gauge<string>;

  const connectorState = getOrCreate(
    registry,
    'jobradar_mastodon_connector_state',
    () =>
      new Gauge({
        name: 'jobradar_mastodon_connector_state',
        help: 'Mastodon aggregate connector health state (disabled=0, starting=1, running=2, connecting=3, reconnecting=4, degraded=5, rate_limited=6, auth_required=7, failed=8, stopped=9)',
        registers: [registry],
      }),
  ) as Gauge<string>;

  return {
    connections,
    reconnectsTotal,
    eventsTotal,
    candidatesTotal,
    ingestedTotal,
    invalidEventsTotal,
    authErrorsTotal,
    rateLimitsTotal,
    connectionErrorsTotal,
    eventLagSeconds,
    lastEventTimestamp,
    connectorState,
  };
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

export function setMastodonStateGauge(metrics: MastodonMetrics, state: string): void {
  metrics.connectorState.set(STATE_GAUGE_VALUES[state] ?? 8);
}
