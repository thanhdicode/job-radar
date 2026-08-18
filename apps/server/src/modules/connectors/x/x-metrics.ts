import { Counter, Gauge, Histogram, type Metric, type Registry } from 'prom-client';

export interface XMetrics {
  connected: Gauge<string>;
  streamConnectionsTotal: Counter<string>;
  streamReconnectsTotal: Counter<string>;
  streamErrorsTotal: Counter<string>;
  postsReceivedTotal: Counter<string>;
  candidatesTotal: Counter<string>;
  ingestedTotal: Counter<string>;
  invalidEventsTotal: Counter<string>;
  authErrorsTotal: Counter<string>;
  rateLimitsTotal: Counter<string>;
  detectionDelaySeconds: Histogram<string>;
  lastEventTimestamp: Gauge<string>;
  ruleCount: Gauge<string>;
  ruleReconcileTotal: Counter<string>;
  ruleAddTotal: Counter<string>;
  ruleDeleteTotal: Counter<string>;
  ruleErrorsTotal: Counter<string>;
  usageDailyPosts: Gauge<string>;
  usageMonthlyPosts: Gauge<string>;
  costGuardSoftLimitTotal: Counter<string>;
  costGuardHardLimitTotal: Counter<string>;
  ruleMatchedPostsTotal: Counter<string>;
  ruleCandidatePostsTotal: Counter<string>;
  ruleAlertPostsTotal: Counter<string>;
  connectorState: Gauge<string>;
}

const LAG_BUCKETS = [1, 5, 15, 30, 60, 120, 300, 600, 1800, 3600];

function getOrCreate<T extends Metric>(registry: Registry, name: string, make: () => T): T {
  const existing = registry.getSingleMetric(name);
  if (existing) return existing as T;
  return make();
}

export function createXMetrics(registry: Registry): XMetrics {
  const connected = getOrCreate(registry, 'jobradar_x_connected', () => new Gauge({
    name: 'jobradar_x_connected',
    help: 'Whether the X filtered stream is connected',
    registers: [registry],
  })) as Gauge<string>;
  const streamConnectionsTotal = counter(registry, 'jobradar_x_stream_connections_total', 'Total X stream connections');
  const streamReconnectsTotal = counter(registry, 'jobradar_x_stream_reconnects_total', 'Total X stream reconnects', ['reason']);
  const streamErrorsTotal = counter(registry, 'jobradar_x_stream_errors_total', 'Total X stream errors', ['category']);
  const postsReceivedTotal = counter(registry, 'jobradar_x_posts_received_total', 'Total X posts received');
  const candidatesTotal = counter(registry, 'jobradar_x_candidates_total', 'Total X posts passing CandidateGate');
  const ingestedTotal = counter(registry, 'jobradar_x_ingested_total', 'Total X posts sent to processOpportunity');
  const invalidEventsTotal = counter(registry, 'jobradar_x_invalid_events_total', 'Total invalid X stream payloads');
  const authErrorsTotal = counter(registry, 'jobradar_x_auth_errors_total', 'Total X auth errors');
  const rateLimitsTotal = counter(registry, 'jobradar_x_rate_limits_total', 'Total X rate limits');
  const detectionDelaySeconds = getOrCreate(registry, 'jobradar_x_detection_delay_seconds', () => new Histogram({
    name: 'jobradar_x_detection_delay_seconds',
    help: 'X detection delay: receivedAt - post created_at',
    registers: [registry],
    buckets: LAG_BUCKETS,
  })) as Histogram<string>;
  const lastEventTimestamp = getOrCreate(registry, 'jobradar_x_last_event_timestamp_seconds', () => new Gauge({
    name: 'jobradar_x_last_event_timestamp_seconds',
    help: 'Unix timestamp of the last X event or keepalive observed',
    registers: [registry],
  })) as Gauge<string>;
  const ruleCount = getOrCreate(registry, 'jobradar_x_rule_count', () => new Gauge({
    name: 'jobradar_x_rule_count',
    help: 'Number of compiled managed X rules',
    registers: [registry],
  })) as Gauge<string>;
  const ruleReconcileTotal = counter(registry, 'jobradar_x_rule_reconcile_total', 'Total X rule reconciliations', ['result']);
  const ruleAddTotal = counter(registry, 'jobradar_x_rule_add_total', 'Total X rules added');
  const ruleDeleteTotal = counter(registry, 'jobradar_x_rule_delete_total', 'Total X rules deleted');
  const ruleErrorsTotal = counter(registry, 'jobradar_x_rule_errors_total', 'Total X rule errors', ['category']);
  const usageDailyPosts = getOrCreate(registry, 'jobradar_x_usage_daily_posts', () => new Gauge({
    name: 'jobradar_x_usage_daily_posts',
    help: 'Estimated X delivered Posts in the current UTC day',
    registers: [registry],
  })) as Gauge<string>;
  const usageMonthlyPosts = getOrCreate(registry, 'jobradar_x_usage_monthly_posts', () => new Gauge({
    name: 'jobradar_x_usage_monthly_posts',
    help: 'Estimated X delivered Posts in the current UTC month',
    registers: [registry],
  })) as Gauge<string>;
  const costGuardSoftLimitTotal = counter(registry, 'jobradar_x_cost_guard_soft_limit_total', 'Total X cost soft-limit transitions', ['window']);
  const costGuardHardLimitTotal = counter(registry, 'jobradar_x_cost_guard_hard_limit_total', 'Total X cost hard-limit transitions', ['window']);
  const ruleMatchedPostsTotal = counter(registry, 'jobradar_x_rule_matched_posts_total', 'X posts matched per managed rule tag', ['rule_tag']);
  const ruleCandidatePostsTotal = counter(registry, 'jobradar_x_rule_candidate_posts_total', 'X candidates per managed rule tag', ['rule_tag']);
  const ruleAlertPostsTotal = counter(registry, 'jobradar_x_rule_alert_posts_total', 'X alerted posts per managed rule tag', ['rule_tag']);
  const connectorState = getOrCreate(registry, 'jobradar_x_connector_state', () => new Gauge({
    name: 'jobradar_x_connector_state',
    help: 'X connector health state gauge',
    registers: [registry],
  })) as Gauge<string>;

  return {
    connected,
    streamConnectionsTotal,
    streamReconnectsTotal,
    streamErrorsTotal,
    postsReceivedTotal,
    candidatesTotal,
    ingestedTotal,
    invalidEventsTotal,
    authErrorsTotal,
    rateLimitsTotal,
    detectionDelaySeconds,
    lastEventTimestamp,
    ruleCount,
    ruleReconcileTotal,
    ruleAddTotal,
    ruleDeleteTotal,
    ruleErrorsTotal,
    usageDailyPosts,
    usageMonthlyPosts,
    costGuardSoftLimitTotal,
    costGuardHardLimitTotal,
    ruleMatchedPostsTotal,
    ruleCandidatePostsTotal,
    ruleAlertPostsTotal,
    connectorState,
  };
}

export function setXStateGauge(metrics: XMetrics, state: string): void {
  metrics.connectorState.set(STATE_VALUES[state] ?? 10);
}

const STATE_VALUES: Record<string, number> = {
  DISABLED: 0,
  STARTING: 1,
  RECONCILING_RULES: 2,
  CONNECTING: 3,
  RUNNING: 4,
  DEGRADED: 5,
  RATE_LIMITED: 6,
  AUTH_REQUIRED: 7,
  COST_LIMIT_REACHED: 8,
  RECONNECTING: 9,
  FAILED: 10,
  STOPPED: 11,
};

function counter(
  registry: Registry,
  name: string,
  help: string,
  labelNames: string[] = [],
): Counter<string> {
  return getOrCreate(registry, name, () => new Counter({
    name,
    help,
    registers: [registry],
    labelNames,
  })) as Counter<string>;
}

