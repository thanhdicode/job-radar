import { Counter, Gauge, Histogram, type Metric, type Registry } from 'prom-client';

/**
 * Prometheus metrics for the Discord community source connector.
 *
 * Labels are low-cardinality: only bounded operator-defined guild names
 * (never raw guild IDs) and admission reason codes.
 */
export interface DiscordMetrics {
  connectionsTotal: Counter<string>;
  reconnectsTotal: Counter<string>;
  resumesTotal: Counter<string>;
  heartbeatsTotal: Counter<string>;
  heartbeatAcksTotal: Counter<string>;
  dispatchesTotal: Counter<string>;
  messagesTotal: Counter<string>;
  allowlistRejectedTotal: Counter<string>;
  botMessagesIgnoredTotal: Counter<string>;
  webhookMessagesIgnoredTotal: Counter<string>;
  candidatesTotal: Counter<string>;
  ingestedTotal: Counter<string>;
  invalidEventsTotal: Counter<string>;
  authIntentFailuresTotal: Counter<string>;
  gatewayErrorsTotal: Counter<string>;
  queueDepth: Gauge<string>;
  queueDroppedTotal: Counter<string>;
  detectionDelaySeconds: Histogram<string>;
  lastEventTimestamp: Gauge<string>;
  connectorState: Gauge<string>;
}

const DETECTION_BUCKETS = [1, 5, 15, 30, 60, 120, 300, 600, 1800, 3600];

function getOrCreate<T extends Metric>(registry: Registry, name: string, make: () => T): T {
  const existing = registry.getSingleMetric(name);
  if (existing) return existing as T;
  return make();
}

export function createDiscordMetrics(registry: Registry): DiscordMetrics {
  const connectionsTotal = getOrCreate(
    registry,
    'jobradar_discord_connections_total',
    () =>
      new Counter({
        name: 'jobradar_discord_connections_total',
        help: 'Total Discord Gateway connections',
        registers: [registry],
      }),
  ) as Counter<string>;

  const reconnectsTotal = getOrCreate(
    registry,
    'jobradar_discord_reconnects_total',
    () =>
      new Counter({
        name: 'jobradar_discord_reconnects_total',
        help: 'Total Discord Gateway reconnects',
        registers: [registry],
        labelNames: ['reason'],
      }),
  ) as Counter<string>;

  const resumesTotal = getOrCreate(
    registry,
    'jobradar_discord_resumes_total',
    () =>
      new Counter({
        name: 'jobradar_discord_resumes_total',
        help: 'Total Discord Gateway resume attempts',
        registers: [registry],
      }),
  ) as Counter<string>;

  const heartbeatsTotal = getOrCreate(
    registry,
    'jobradar_discord_heartbeats_total',
    () =>
      new Counter({
        name: 'jobradar_discord_heartbeats_total',
        help: 'Total Discord Gateway heartbeats sent',
        registers: [registry],
      }),
  ) as Counter<string>;

  const heartbeatAcksTotal = getOrCreate(
    registry,
    'jobradar_discord_heartbeat_acks_total',
    () =>
      new Counter({
        name: 'jobradar_discord_heartbeat_acks_total',
        help: 'Total Discord Gateway HEARTBEAT_ACK events received',
        registers: [registry],
      }),
  ) as Counter<string>;

  const dispatchesTotal = getOrCreate(
    registry,
    'jobradar_discord_dispatches_total',
    () =>
      new Counter({
        name: 'jobradar_discord_dispatches_total',
        help: 'Total Discord Gateway DISPATCH events received',
        registers: [registry],
        labelNames: ['event'],
      }),
  ) as Counter<string>;

  const messagesTotal = getOrCreate(
    registry,
    'jobradar_discord_messages_total',
    () =>
      new Counter({
        name: 'jobradar_discord_messages_total',
        help: 'Total Discord messages admitted',
        registers: [registry],
      }),
  ) as Counter<string>;

  const allowlistRejectedTotal = getOrCreate(
    registry,
    'jobradar_discord_allowlist_rejected_total',
    () =>
      new Counter({
        name: 'jobradar_discord_allowlist_rejected_total',
        help: 'Total Discord messages rejected by allowlist/admission',
        registers: [registry],
        labelNames: ['reason'],
      }),
  ) as Counter<string>;

  const botMessagesIgnoredTotal = getOrCreate(
    registry,
    'jobradar_discord_bot_messages_ignored_total',
    () =>
      new Counter({
        name: 'jobradar_discord_bot_messages_ignored_total',
        help: 'Total Discord bot-authored messages ignored',
        registers: [registry],
      }),
  ) as Counter<string>;

  const webhookMessagesIgnoredTotal = getOrCreate(
    registry,
    'jobradar_discord_webhook_messages_ignored_total',
    () =>
      new Counter({
        name: 'jobradar_discord_webhook_messages_ignored_total',
        help: 'Total Discord webhook-authored messages ignored',
        registers: [registry],
      }),
  ) as Counter<string>;

  const candidatesTotal = getOrCreate(
    registry,
    'jobradar_discord_candidates_total',
    () =>
      new Counter({
        name: 'jobradar_discord_candidates_total',
        help: 'Total Discord messages passing CandidateGate',
        registers: [registry],
      }),
  ) as Counter<string>;

  const ingestedTotal = getOrCreate(
    registry,
    'jobradar_discord_ingested_total',
    () =>
      new Counter({
        name: 'jobradar_discord_ingested_total',
        help: 'Total Discord messages sent through the ingestion boundary',
        registers: [registry],
      }),
  ) as Counter<string>;

  const invalidEventsTotal = getOrCreate(
    registry,
    'jobradar_discord_invalid_events_total',
    () =>
      new Counter({
        name: 'jobradar_discord_invalid_events_total',
        help: 'Total Discord Gateway events rejected by schema validation',
        registers: [registry],
      }),
  ) as Counter<string>;

  const authIntentFailuresTotal = getOrCreate(
    registry,
    'jobradar_discord_auth_intent_failures_total',
    () =>
      new Counter({
        name: 'jobradar_discord_auth_intent_failures_total',
        help: 'Total Discord Gateway authentication/intent failures (fatal)',
        registers: [registry],
        labelNames: ['code'],
      }),
  ) as Counter<string>;

  const gatewayErrorsTotal = getOrCreate(
    registry,
    'jobradar_discord_gateway_errors_total',
    () =>
      new Counter({
        name: 'jobradar_discord_gateway_errors_total',
        help: 'Total Discord Gateway errors',
        registers: [registry],
        labelNames: ['code'],
      }),
  ) as Counter<string>;

  const queueDepth = getOrCreate(
    registry,
    'jobradar_discord_queue_depth',
    () =>
      new Gauge({
        name: 'jobradar_discord_queue_depth',
        help: 'Current Discord message processing queue depth',
        registers: [registry],
      }),
  ) as Gauge<string>;

  const queueDroppedTotal = getOrCreate(
    registry,
    'jobradar_discord_queue_dropped_total',
    () =>
      new Counter({
        name: 'jobradar_discord_queue_dropped_total',
        help: 'Total Discord messages dropped due to backpressure queue overflow',
        registers: [registry],
      }),
  ) as Counter<string>;

  const detectionDelaySeconds = getOrCreate(
    registry,
    'jobradar_discord_detection_delay_seconds',
    () =>
      new Histogram({
        name: 'jobradar_discord_detection_delay_seconds',
        help: 'Discord detection delay: receivedAt - message timestamp',
        registers: [registry],
        buckets: DETECTION_BUCKETS,
      }),
  ) as Histogram<string>;

  const lastEventTimestamp = getOrCreate(
    registry,
    'jobradar_discord_last_event_timestamp_seconds',
    () =>
      new Gauge({
        name: 'jobradar_discord_last_event_timestamp_seconds',
        help: 'Unix timestamp of the last received Discord Gateway event',
        registers: [registry],
      }),
  ) as Gauge<string>;

  const connectorState = getOrCreate(
    registry,
    'jobradar_discord_connector_state',
    () =>
      new Gauge({
        name: 'jobradar_discord_connector_state',
        help:
          'Discord connector health state (disabled=0, starting=1, running=2, connecting=3, reconnecting=4, degraded=5, rate_limited=6, auth_required=7, config_required=8, failed=11, stopped=12)',
        registers: [registry],
      }),
  ) as Gauge<string>;

  return {
    connectionsTotal,
    reconnectsTotal,
    resumesTotal,
    heartbeatsTotal,
    heartbeatAcksTotal,
    dispatchesTotal,
    messagesTotal,
    allowlistRejectedTotal,
    botMessagesIgnoredTotal,
    webhookMessagesIgnoredTotal,
    candidatesTotal,
    ingestedTotal,
    invalidEventsTotal,
    authIntentFailuresTotal,
    gatewayErrorsTotal,
    queueDepth,
    queueDroppedTotal,
    detectionDelaySeconds,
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
  CONFIG_REQUIRED: 8,
  COST_LIMIT_REACHED: 9,
  RECONCILING_RULES: 10,
  FAILED: 11,
  STOPPED: 12,
};

export function setDiscordStateGauge(metrics: DiscordMetrics, state: string): void {
  metrics.connectorState.set(STATE_GAUGE_VALUES[state] ?? 11);
}
