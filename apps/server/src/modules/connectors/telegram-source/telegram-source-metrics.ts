import { Counter, Gauge, Histogram, type Metric, type Registry } from 'prom-client';

/**
 * Prometheus metrics for the Telegram community source connector.
 *
 * Labels are low-cardinality: only bounded operator-defined category labels
 * (never raw chat IDs) and admission reason codes.
 */
export interface TelegramSourceMetrics {
  updatesTotal: Counter<string>;
  messagesTotal: Counter<string>;
  allowlistRejectedTotal: Counter<string>;
  botMessagesIgnoredTotal: Counter<string>;
  emptyMessagesTotal: Counter<string>;
  candidatesTotal: Counter<string>;
  ingestedTotal: Counter<string>;
  invalidUpdatesTotal: Counter<string>;
  detectionDelaySeconds: Histogram<string>;
  lastUpdateTimestamp: Gauge<string>;
  connectorState: Gauge<string>;
}

const DETECTION_BUCKETS = [1, 5, 15, 30, 60, 120, 300, 600, 1800, 3600];

function getOrCreate<T extends Metric>(registry: Registry, name: string, make: () => T): T {
  const existing = registry.getSingleMetric(name);
  if (existing) return existing as T;
  return make();
}

export function createTelegramSourceMetrics(registry: Registry): TelegramSourceMetrics {
  const updatesTotal = getOrCreate(
    registry,
    'jobradar_telegram_source_updates_total',
    () =>
      new Counter({
        name: 'jobradar_telegram_source_updates_total',
        help: 'Total Telegram source webhook updates received',
        registers: [registry],
      }),
  ) as Counter<string>;

  const messagesTotal = getOrCreate(
    registry,
    'jobradar_telegram_source_messages_total',
    () =>
      new Counter({
        name: 'jobradar_telegram_source_messages_total',
        help: 'Total Telegram source messages admitted by chat type',
        registers: [registry],
        labelNames: ['chat_type'],
      }),
  ) as Counter<string>;

  const allowlistRejectedTotal = getOrCreate(
    registry,
    'jobradar_telegram_source_allowlist_rejected_total',
    () =>
      new Counter({
        name: 'jobradar_telegram_source_allowlist_rejected_total',
        help: 'Total Telegram source updates rejected by allowlist/admission',
        registers: [registry],
        labelNames: ['reason'],
      }),
  ) as Counter<string>;

  const botMessagesIgnoredTotal = getOrCreate(
    registry,
    'jobradar_telegram_source_bot_messages_ignored_total',
    () =>
      new Counter({
        name: 'jobradar_telegram_source_bot_messages_ignored_total',
        help: 'Total Telegram source bot-authored messages ignored',
        registers: [registry],
      }),
  ) as Counter<string>;

  const emptyMessagesTotal = getOrCreate(
    registry,
    'jobradar_telegram_source_empty_messages_total',
    () =>
      new Counter({
        name: 'jobradar_telegram_source_empty_messages_total',
        help: 'Total Telegram source empty/media-only messages ignored',
        registers: [registry],
      }),
  ) as Counter<string>;

  const candidatesTotal = getOrCreate(
    registry,
    'jobradar_telegram_source_candidates_total',
    () =>
      new Counter({
        name: 'jobradar_telegram_source_candidates_total',
        help: 'Total Telegram source messages passing CandidateGate',
        registers: [registry],
      }),
  ) as Counter<string>;

  const ingestedTotal = getOrCreate(
    registry,
    'jobradar_telegram_source_ingested_total',
    () =>
      new Counter({
        name: 'jobradar_telegram_source_ingested_total',
        help: 'Total Telegram source messages sent through the ingestion boundary',
        registers: [registry],
      }),
  ) as Counter<string>;

  const invalidUpdatesTotal = getOrCreate(
    registry,
    'jobradar_telegram_source_invalid_updates_total',
    () =>
      new Counter({
        name: 'jobradar_telegram_source_invalid_updates_total',
        help: 'Total Telegram source updates rejected by schema validation',
        registers: [registry],
      }),
  ) as Counter<string>;

  const detectionDelaySeconds = getOrCreate(
    registry,
    'jobradar_telegram_source_detection_delay_seconds',
    () =>
      new Histogram({
        name: 'jobradar_telegram_source_detection_delay_seconds',
        help: 'Telegram source detection delay: receivedAt - message date',
        registers: [registry],
        buckets: DETECTION_BUCKETS,
      }),
  ) as Histogram<string>;

  const lastUpdateTimestamp = getOrCreate(
    registry,
    'jobradar_telegram_source_last_update_timestamp_seconds',
    () =>
      new Gauge({
        name: 'jobradar_telegram_source_last_update_timestamp_seconds',
        help: 'Unix timestamp of the last received Telegram source update',
        registers: [registry],
      }),
  ) as Gauge<string>;

  const connectorState = getOrCreate(
    registry,
    'jobradar_telegram_source_connector_state',
    () =>
      new Gauge({
        name: 'jobradar_telegram_source_connector_state',
        help:
          'Telegram source connector health state (disabled=0, starting=1, running=2, connecting=3, reconnecting=4, degraded=5, rate_limited=6, auth_required=7, config_required=8, failed=11, stopped=12)',
        registers: [registry],
      }),
  ) as Gauge<string>;

  return {
    updatesTotal,
    messagesTotal,
    allowlistRejectedTotal,
    botMessagesIgnoredTotal,
    emptyMessagesTotal,
    candidatesTotal,
    ingestedTotal,
    invalidUpdatesTotal,
    detectionDelaySeconds,
    lastUpdateTimestamp,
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

export function setTelegramSourceStateGauge(metrics: TelegramSourceMetrics, state: string): void {
  metrics.connectorState.set(STATE_GAUGE_VALUES[state] ?? 11);
}
