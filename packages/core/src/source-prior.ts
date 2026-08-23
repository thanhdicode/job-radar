/**
 * Source Prior scoring — computes a score adjustment based on historical
 * conversion rate per source. Sources with higher conversion rates get
 * a boost; sources with lower rates get a penalty.
 *
 * This module is intentionally decoupled from the feedback loop — it
 * reads pre-computed conversion rates from the source_prior table.
 */

export interface SourcePriorStats {
  sourceId: string;
  totalObservations: number;
  totalConverted: number;
  conversionRate: number; // 0.0 - 1.0
}

/**
 * Compute source prior score (0 to max).
 *
 * - conversionRate >= 0.5  → max (strong historical signal)
 * - conversionRate >= 0.2  → 60% of max
 * - conversionRate >= 0.05 → 30% of max
 * - conversionRate <  0.05 → 0 (insufficient data or poor signal)
 * - totalObservations < 10 → 0 (not enough data)
 */
export function computeSourcePriorScore(stats: SourcePriorStats | null, max: number): number {
  if (!stats || stats.totalObservations < 10) return 0;
  const rate = stats.conversionRate;
  if (rate >= 0.5) return max;
  if (rate >= 0.2) return Math.round(max * 0.6);
  if (rate >= 0.05) return Math.round(max * 0.3);
  return 0;
}

/**
 * In-memory store for source prior stats.
 * Production implementation reads from source_prior table.
 */
export class InMemorySourcePriorStore {
  private stats = new Map<string, SourcePriorStats>();

  async getStats(sourceId: string): Promise<SourcePriorStats | null> {
    return this.stats.get(sourceId) ?? null;
  }

  async recordObservation(sourceId: string, converted: boolean): Promise<void> {
    const existing = this.stats.get(sourceId);
    if (!existing) {
      this.stats.set(sourceId, {
        sourceId,
        totalObservations: 1,
        totalConverted: converted ? 1 : 0,
        conversionRate: converted ? 1.0 : 0.0,
      });
      return;
    }
    const newTotal = existing.totalObservations + 1;
    const newConverted = existing.totalConverted + (converted ? 1 : 0);
    this.stats.set(sourceId, {
      sourceId,
      totalObservations: newTotal,
      totalConverted: newConverted,
      conversionRate: newConverted / newTotal,
    });
  }
}
