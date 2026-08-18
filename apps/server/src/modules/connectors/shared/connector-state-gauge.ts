/**
 * Numeric mapping for the canonical connector health states used in Prometheus
 * gauges. Shared between all connectors so the legend is consistent.
 */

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

export function connectorStateValue(state: string): number {
  return STATE_GAUGE_VALUES[state] ?? 11;
}
