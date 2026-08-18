import type { Logger } from '@job-radar/observability';

/**
 * Cost guard for AI enrichment.
 * Tracks request count, estimated tokens, and estimated cost.
 * Stops enrichment when daily cap is reached without stopping the hot path.
 */

export interface CostGuardConfig {
  dailyCostCapUsd: number;
  monthlyCostCapUsd: number;
  maxRequestsPerDay: number;
}

export interface CostGuardState {
  date: string; // YYYY-MM-DD UTC
  month: string; // YYYY-MM UTC
  requestCount: number;
  tokensUsed: number;
  estimatedCostUsd: number;
  monthlyCostUsd: number;
  capped: boolean;
  capReason: string | null;
}

export class CostGuard {
  private state: CostGuardState;
  private readonly dailyResetMs = 24 * 60 * 60 * 1000;

  constructor(
    private readonly config: CostGuardConfig,
    private readonly logger: Logger,
  ) {
    this.state = this.freshState();
  }

  private freshState(): CostGuardState {
    const now = new Date();
    return {
      date: now.toISOString().slice(0, 10),
      month: now.toISOString().slice(0, 7),
      requestCount: 0,
      tokensUsed: 0,
      estimatedCostUsd: 0,
      monthlyCostUsd: 0,
      capped: false,
      capReason: null,
    };
  }

  private maybeReset(): void {
    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    const thisMonth = now.toISOString().slice(0, 7);

    if (this.state.date !== today) {
      // Daily reset
      this.state.date = today;
      this.state.requestCount = 0;
      this.state.tokensUsed = 0;
      this.state.estimatedCostUsd = 0;
      this.state.capped = false;
      this.state.capReason = null;
    }

    if (this.state.month !== thisMonth) {
      // Monthly reset
      this.state.month = thisMonth;
      this.state.monthlyCostUsd = 0;
    }
  }

  canEnrich(): boolean {
    this.maybeReset();
    if (this.state.capped) return false;

    if (this.config.dailyCostCapUsd > 0 && this.state.estimatedCostUsd >= this.config.dailyCostCapUsd) {
      this.state.capped = true;
      this.state.capReason = 'DAILY_COST_CAP_EXCEEDED';
      this.logger.warn(
        { cost: this.state.estimatedCostUsd, cap: this.config.dailyCostCapUsd },
        'enrichment daily cost cap exceeded',
      );
      return false;
    }

    if (this.config.monthlyCostCapUsd > 0 && this.state.monthlyCostUsd >= this.config.monthlyCostCapUsd) {
      this.state.capped = true;
      this.state.capReason = 'MONTHLY_COST_CAP_EXCEEDED';
      this.logger.warn(
        { cost: this.state.monthlyCostUsd, cap: this.config.monthlyCostCapUsd },
        'enrichment monthly cost cap exceeded',
      );
      return false;
    }

    if (this.config.maxRequestsPerDay > 0 && this.state.requestCount >= this.config.maxRequestsPerDay) {
      this.state.capped = true;
      this.state.capReason = 'DAILY_REQUEST_CAP_EXCEEDED';
      this.logger.warn(
        { count: this.state.requestCount, cap: this.config.maxRequestsPerDay },
        'enrichment daily request cap exceeded',
      );
      return false;
    }

    return true;
  }

  recordUsage(tokens: number, costUsd: number): void {
    this.maybeReset();
    this.state.requestCount += 1;
    this.state.tokensUsed += tokens;
    this.state.estimatedCostUsd += costUsd;
    this.state.monthlyCostUsd += costUsd;
  }

  getState(): CostGuardState {
    this.maybeReset();
    return { ...this.state };
  }

  isCapped(): boolean {
    this.maybeReset();
    return this.state.capped;
  }
}
