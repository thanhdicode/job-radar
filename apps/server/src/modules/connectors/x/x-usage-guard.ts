import type pg from 'pg';
import type { XMetrics } from './x-metrics.js';

export interface XUsageGuardConfig {
  enabled: boolean;
  sourceId: string;
  dailySoftLimit: number;
  dailyHardLimit: number;
  monthlySoftLimit: number;
  monthlyHardLimit: number;
}

export interface XUsageSnapshot {
  dailyWindow: string;
  monthlyWindow: string;
  dailyPosts: number;
  monthlyPosts: number;
  dailyUniquePostIds: number;
  dailySoftReached: boolean;
  dailyHardReached: boolean;
  monthlySoftReached: boolean;
  monthlyHardReached: boolean;
}

interface PersistedUsageState {
  dailyWindow?: string;
  monthlyWindow?: string;
  dailyPosts?: number;
  monthlyPosts?: number;
  dailyPostIds?: string[];
  softWarnedDaily?: string;
  softWarnedMonthly?: string;
  hardWarnedDaily?: string;
  hardWarnedMonthly?: string;
}

export class XUsageGuard {
  private state: Required<PersistedUsageState>;

  constructor(
    private readonly cfg: XUsageGuardConfig,
    private readonly pool: pg.Pool,
    private readonly metrics: XMetrics,
    private readonly nowProvider: () => Date = () => new Date(),
  ) {
    const now = this.nowProvider();
    this.state = {
      dailyWindow: utcDay(now),
      monthlyWindow: utcMonth(now),
      dailyPosts: 0,
      monthlyPosts: 0,
      dailyPostIds: [],
      softWarnedDaily: '',
      softWarnedMonthly: '',
      hardWarnedDaily: '',
      hardWarnedMonthly: '',
    };
  }

  async load(): Promise<void> {
    const { rows } = await this.pool.query(
      'SELECT state_json FROM connector_usage_state WHERE source_id = $1',
      [this.cfg.sourceId],
    );
    if (rows.length > 0) {
      const raw = rows[0]!.state_json as PersistedUsageState;
      this.state = {
        dailyWindow: raw.dailyWindow ?? this.state.dailyWindow,
        monthlyWindow: raw.monthlyWindow ?? this.state.monthlyWindow,
        dailyPosts: raw.dailyPosts ?? 0,
        monthlyPosts: raw.monthlyPosts ?? 0,
        dailyPostIds: raw.dailyPostIds ?? [],
        softWarnedDaily: raw.softWarnedDaily ?? '',
        softWarnedMonthly: raw.softWarnedMonthly ?? '',
        hardWarnedDaily: raw.hardWarnedDaily ?? '',
        hardWarnedMonthly: raw.hardWarnedMonthly ?? '',
      };
    }
    await this.rolloverIfNeeded();
    this.syncMetrics();
  }

  async recordDeliveredPost(postId: string): Promise<XUsageSnapshot> {
    await this.rolloverIfNeeded();
    if (this.cfg.enabled) {
      this.state.dailyPosts += 1;
      this.state.monthlyPosts += 1;
      if (!this.state.dailyPostIds.includes(postId)) {
        this.state.dailyPostIds.push(postId);
        if (this.state.dailyPostIds.length > 20_000) {
          this.state.dailyPostIds = this.state.dailyPostIds.slice(-20_000);
        }
      }
    }
    const beforeSoftDaily = this.state.softWarnedDaily;
    const beforeSoftMonthly = this.state.softWarnedMonthly;
    const beforeHardDaily = this.state.hardWarnedDaily;
    const beforeHardMonthly = this.state.hardWarnedMonthly;
    const snapshot = this.snapshot();
    if (snapshot.dailySoftReached && beforeSoftDaily !== this.state.dailyWindow) {
      this.state.softWarnedDaily = this.state.dailyWindow;
      this.metrics.costGuardSoftLimitTotal.labels('daily').inc();
    }
    if (snapshot.monthlySoftReached && beforeSoftMonthly !== this.state.monthlyWindow) {
      this.state.softWarnedMonthly = this.state.monthlyWindow;
      this.metrics.costGuardSoftLimitTotal.labels('monthly').inc();
    }
    if (snapshot.dailyHardReached && beforeHardDaily !== this.state.dailyWindow) {
      this.state.hardWarnedDaily = this.state.dailyWindow;
      this.metrics.costGuardHardLimitTotal.labels('daily').inc();
    }
    if (snapshot.monthlyHardReached && beforeHardMonthly !== this.state.monthlyWindow) {
      this.state.hardWarnedMonthly = this.state.monthlyWindow;
      this.metrics.costGuardHardLimitTotal.labels('monthly').inc();
    }
    await this.save();
    this.syncMetrics();
    return this.snapshot();
  }

  async hardLimitReached(): Promise<boolean> {
    await this.rolloverIfNeeded();
    const snapshot = this.snapshot();
    return snapshot.dailyHardReached || snapshot.monthlyHardReached;
  }

  snapshot(): XUsageSnapshot {
    return {
      dailyWindow: this.state.dailyWindow,
      monthlyWindow: this.state.monthlyWindow,
      dailyPosts: this.state.dailyPosts,
      monthlyPosts: this.state.monthlyPosts,
      dailyUniquePostIds: this.state.dailyPostIds.length,
      dailySoftReached: this.cfg.enabled && this.state.dailyPosts >= this.cfg.dailySoftLimit,
      dailyHardReached: this.cfg.enabled && this.state.dailyPosts >= this.cfg.dailyHardLimit,
      monthlySoftReached: this.cfg.enabled && this.state.monthlyPosts >= this.cfg.monthlySoftLimit,
      monthlyHardReached: this.cfg.enabled && this.state.monthlyPosts >= this.cfg.monthlyHardLimit,
    };
  }

  async save(): Promise<void> {
    await this.pool.query(
      `INSERT INTO connector_usage_state (source_id, state_json, updated_at)
       VALUES ($1, $2, now())
       ON CONFLICT (source_id)
       DO UPDATE SET state_json = $2, updated_at = now()`,
      [this.cfg.sourceId, JSON.stringify(this.state)],
    );
  }

  private async rolloverIfNeeded(): Promise<void> {
    const now = this.nowProvider();
    const day = utcDay(now);
    const month = utcMonth(now);
    let changed = false;
    if (this.state.dailyWindow !== day) {
      this.state.dailyWindow = day;
      this.state.dailyPosts = 0;
      this.state.dailyPostIds = [];
      this.state.softWarnedDaily = '';
      this.state.hardWarnedDaily = '';
      changed = true;
    }
    if (this.state.monthlyWindow !== month) {
      this.state.monthlyWindow = month;
      this.state.monthlyPosts = 0;
      this.state.softWarnedMonthly = '';
      this.state.hardWarnedMonthly = '';
      changed = true;
    }
    if (changed) await this.save();
  }

  private syncMetrics(): void {
    this.metrics.usageDailyPosts.set(this.state.dailyPosts);
    this.metrics.usageMonthlyPosts.set(this.state.monthlyPosts);
  }
}

function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function utcMonth(date: Date): string {
  return date.toISOString().slice(0, 7);
}

