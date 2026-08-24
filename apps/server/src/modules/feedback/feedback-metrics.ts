/**
 * Prometheus metrics for the scoring feedback loop.
 *
 * Exposes counters for each feedback action so operators can track how
 * users are responding to scored opportunities and detect drift.
 */
import { Counter, type Metric, type Registry } from 'prom-client';
import type { FeedbackAction } from '@openjob/contracts';

export interface FeedbackMetrics {
  /** Increment the counter for a single feedback action. */
  record(action: FeedbackAction): void;
}

function getOrCreate<T extends Metric>(registry: Registry, name: string, make: () => T): T {
  const existing = registry.getSingleMetric(name);
  if (existing) return existing as T;
  return make();
}

/**
 * Create feedback Prometheus counters bound to the given registry.
 *
 * Counters:
 *  - openjob_feedback_total{action="NOT_RELEVANT"}
 *  - openjob_feedback_total{action="CONTACTED"}
 *  - openjob_feedback_total{action="WON"}
 *  - openjob_feedback_total{action="LOST"}
 *  - openjob_feedback_total{action="SAVED"}
 */
export function createFeedbackMetrics(registry: Registry): FeedbackMetrics {
  const feedbackTotal = getOrCreate(
    registry,
    'openjob_feedback_total',
    () =>
      new Counter({
        name: 'openjob_feedback_total',
        help: 'Total scoring feedback actions recorded',
        registers: [registry],
        labelNames: ['action'],
      }),
  ) as Counter<string>;

  return {
    record(action: FeedbackAction): void {
      feedbackTotal.inc({ action });
    },
  };
}
