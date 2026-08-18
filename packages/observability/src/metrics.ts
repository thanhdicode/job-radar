import { Histogram, Counter, Registry, collectDefaultMetrics } from 'prom-client';

export interface HotPathMetrics {
  fastScoreDuration: Histogram<string>;
  dbTransactionDuration: Histogram<string>;
  telegramSendDuration: Histogram<string>;
  internalAlertDuration: Histogram<string>;
  eventsIngested: Counter<string>;
  alertsSent: Counter<string>;
  duplicateObservations: Counter<string>;
  suppressedEvents: Counter<string>;
  feedbackReceived: Counter<string>;
}

export function createMetricsRegistry(): Registry {
  const registry = new Registry();
  collectDefaultMetrics({ register: registry });
  return registry;
}

export function createHotPathMetrics(registry: Registry): HotPathMetrics {
  const fastScoreDuration = new Histogram({
    name: 'jobradar_fastscore_duration_seconds',
    help: 'FastScore computation duration',
    registers: [registry],
    buckets: [0.001, 0.002, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25],
  });

  const dbTransactionDuration = new Histogram({
    name: 'jobradar_db_transaction_duration_seconds',
    help: 'Hot-path DB transaction duration',
    registers: [registry],
    buckets: [0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1],
  });

  const telegramSendDuration = new Histogram({
    name: 'jobradar_telegram_send_duration_seconds',
    help: 'Telegram send duration',
    registers: [registry],
    buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 5],
  });

  const internalAlertDuration = new Histogram({
    name: 'jobradar_internal_alert_duration_seconds',
    help: 'Internal alert latency: connector_received_at to telegram_accepted_at',
    registers: [registry],
    buckets: [0.05, 0.1, 0.25, 0.5, 0.75, 1, 2, 5],
  });

  const eventsIngested = new Counter({
    name: 'jobradar_events_ingested_total',
    help: 'Total events ingested',
    registers: [registry],
    labelNames: ['connector_type', 'band'],
  });

  const alertsSent = new Counter({
    name: 'jobradar_alerts_sent_total',
    help: 'Total Telegram alerts sent',
    registers: [registry],
    labelNames: ['band'],
  });

  const duplicateObservations = new Counter({
    name: 'jobradar_duplicate_observations_total',
    help: 'Duplicate source events detected',
    registers: [registry],
  });

  const suppressedEvents = new Counter({
    name: 'jobradar_suppressed_events_total',
    help: 'Events suppressed by hard negatives',
    registers: [registry],
  });

  const feedbackReceived = new Counter({
    name: 'jobradar_feedback_received_total',
    help: 'Feedback callbacks received',
    registers: [registry],
    labelNames: ['kind'],
  });

  return {
    fastScoreDuration,
    dbTransactionDuration,
    telegramSendDuration,
    internalAlertDuration,
    eventsIngested,
    alertsSent,
    duplicateObservations,
    suppressedEvents,
    feedbackReceived,
  };
}

export type { Registry } from 'prom-client';
