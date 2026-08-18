import { Counter, Gauge, Histogram, type Metric, type Registry } from 'prom-client';

/**
 * Prometheus metrics for the Bluesky Jetstream connector.
 *
 * Metric names follow the `jobradar_*` convention. Labels use stable endpoint
 * ids derived from configured hostnames; never raw text/DIDs/post IDs.
 */
export interface BlueskyMetrics {
  connected: Gauge<string>;
  reconnectsTotal: Counter<string>;
  eventsTotal: Counter<string>;
  postsTotal: Counter<string>;
  candidatesTotal: Counter<string>;
  ingestedTotal: Counter<string>;
  invalidEventsTotal: Counter<string>;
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

export function createBlueskyMetrics(registry: Registry): BlueskyMetrics {
  const connected = getOrCreate(
    registry,
    'jobradar_bluesky_connected',
    () =>
      new Gauge({
        name: 'jobradar_bluesky_connected',
        help: 'Whether the Bluesky Jetstream client is currently connected (1) or not (0)',
        registers: [registry],
        labelNames: ['endpoint_id'],
      }),
  ) as Gauge<string>;

  const reconnectsTotal = getOrCreate(
    registry,
    'jobradar_bluesky_reconnects_total',
    () =>
      new Counter({
        name: 'jobradar_bluesky_reconnects_total',
        help: 'Total Bluesky Jetstream reconnects',
        registers: [registry],
        labelNames: ['endpoint_id', 'reason'],
      }),
  ) as Counter<string>;

  const eventsTotal = getOrCreate(
    registry,
    'jobradar_bluesky_events_total',
    () =>
      new Counter({
        name: 'jobradar_bluesky_events_total',
        help: 'Total Bluesky Jetstream events received',
        registers: [registry],
        labelNames: ['endpoint_id', 'kind'],
      }),
  ) as Counter<string>;

  const postsTotal = getOrCreate(
    registry,
    'jobradar_bluesky_posts_total',
    () =>
      new Counter({
        name: 'jobradar_bluesky_posts_total',
        help: 'Total Bluesky app.bsky.feed.post create events',
        registers: [registry],
        labelNames: ['endpoint_id'],
      }),
  ) as Counter<string>;

  const candidatesTotal = getOrCreate(
    registry,
    'jobradar_bluesky_candidates_total',
    () =>
      new Counter({
        name: 'jobradar_bluesky_candidates_total',
        help: 'Total Bluesky posts passing CandidateGate',
        registers: [registry],
        labelNames: ['endpoint_id'],
      }),
  ) as Counter<string>;

  const ingestedTotal = getOrCreate(
    registry,
    'jobradar_bluesky_ingested_total',
    () =>
      new Counter({
        name: 'jobradar_bluesky_ingested_total',
        help: 'Total Bluesky posts sent through the ingestion boundary',
        registers: [registry],
        labelNames: ['endpoint_id'],
      }),
  ) as Counter<string>;

  const invalidEventsTotal = getOrCreate(
    registry,
    'jobradar_bluesky_invalid_events_total',
    () =>
      new Counter({
        name: 'jobradar_bluesky_invalid_events_total',
        help: 'Total Bluesky Jetstream events rejected by schema validation',
        registers: [registry],
        labelNames: ['endpoint_id'],
      }),
  ) as Counter<string>;

  const connectionErrorsTotal = getOrCreate(
    registry,
    'jobradar_bluesky_connection_errors_total',
    () =>
      new Counter({
        name: 'jobradar_bluesky_connection_errors_total',
        help: 'Total Bluesky Jetstream connection errors',
        registers: [registry],
        labelNames: ['endpoint_id', 'category'],
      }),
  ) as Counter<string>;

  const eventLagSeconds = getOrCreate(
    registry,
    'jobradar_bluesky_event_lag_seconds',
    () =>
      new Histogram({
        name: 'jobradar_bluesky_event_lag_seconds',
        help: 'Jetstream event lag: receivedAt - createdAt',
        registers: [registry],
        labelNames: ['endpoint_id'],
        buckets: EVENT_LAG_BUCKETS,
      }),
  ) as Histogram<string>;

  const lastEventTimestamp = getOrCreate(
    registry,
    'jobradar_bluesky_last_event_timestamp_seconds',
    () =>
      new Gauge({
        name: 'jobradar_bluesky_last_event_timestamp_seconds',
        help: 'Unix timestamp of the last received Bluesky Jetstream event',
        registers: [registry],
        labelNames: ['endpoint_id'],
      }),
  ) as Gauge<string>;

  const connectorState = getOrCreate(
    registry,
    'jobradar_bluesky_connector_state',
    () =>
      new Gauge({
        name: 'jobradar_bluesky_connector_state',
        help: 'Bluesky connector health state (disabled=0, starting=1, running=2, connecting=3, reconnecting=4, degraded=5, rate_limited=6, auth_required=7, failed=8, stopped=9)',
        registers: [registry],
      }),
  ) as Gauge<string>;

  return {
    connected,
    reconnectsTotal,
    eventsTotal,
    postsTotal,
    candidatesTotal,
    ingestedTotal,
    invalidEventsTotal,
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

export function setBlueskyStateGauge(metrics: BlueskyMetrics, state: string): void {
  metrics.connectorState.set(STATE_GAUGE_VALUES[state] ?? 8);
}
