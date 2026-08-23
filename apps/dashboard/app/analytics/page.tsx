'use client';

import { useCallback, useEffect, useState } from 'react';
import { AuthGuard } from '@/components/AuthGuard';
import { Shell } from '@/components/Shell';
import { PageState } from '@/components/StateViews';
import { BandDistributionChart } from '@/components/charts/BandDistributionChart';
import { SourcePerformanceChart } from '@/components/charts/SourcePerformanceChart';
import { api, ApiRequestError } from '@/lib/api';
import { formatNumber } from '@/lib/format';
import type { AnalyticsResponse } from '@/lib/types';
import { SlidersHorizontal, TrendingUp, Zap, Target } from 'lucide-react';

const DAY_OPTIONS = [7, 14, 30, 60, 90] as const;

export default function AnalyticsPage() {
  return (
    <AuthGuard>
      <AnalyticsContent />
    </AuthGuard>
  );
}

const BAND_COLORS: Record<string, string> = {
  CRITICAL: '#F43F5E',
  HOT: '#D97706',
  REVIEW: '#8B5CF6',
  STORE_ONLY: '#71717A',
};

function AnalyticsContent() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.analytics(days);
      setData(res);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Failed to load analytics.');
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    void load();
  }, [load]);

  const toNum = (v: number | string | null | undefined): number => {
    if (typeof v === 'number') return v;
    if (typeof v === 'string') return Number(v) || 0;
    return 0;
  };

  const funnel = data?.funnel;
  const detected = toNum(funnel?.detected);
  const alerted = toNum(funnel?.alerted);
  const saved = toNum(funnel?.saved);
  const contacted = toNum(funnel?.contacted);
  const won = toNum(funnel?.won);
  const lost = toNum(funnel?.lost);

  const funnelSteps = [
    { label: 'DETECTED', value: detected, color: '#71717A' },
    { label: 'ALERTED (TELEGRAM)', value: alerted, color: '#8B5CF6' },
    { label: 'SAVED', value: saved, color: '#06B6D4' },
    { label: 'CONTACTED', value: contacted, color: '#D97706' },
    { label: 'WON (CONVERTED)', value: won, color: '#10B981' },
    { label: 'LOST / PASSED', value: lost, color: '#F43F5E' },
  ];

  const maxFunnel = Math.max(1, ...funnelSteps.map((s) => s.value));

  const bySource = data?.bySource ?? [];
  const chartSourceData = bySource.map((s) => ({
    source: s.source,
    leads: s.count,
  }));

  const byBand = data?.byBand ?? [];
  const chartBandData = byBand.map((b) => ({
    name: b.band,
    value: b.count,
    color: BAND_COLORS[b.band] ?? '#71717A',
  }));

  const conversionRate = alerted > 0 ? ((won / alerted) * 100).toFixed(1) : '0.0';

  return (
    <Shell
      title="Conversion Telemetry"
      subtitle={`Conversion funnel and scoring performance over last ${days} days`}
    >
      <div className="space-y-5">
        {/* Timeframe Bar */}
        <div className="flex items-center justify-between bg-bg-surface p-3 rounded-card border border-border">
          <div className="flex items-center gap-2 text-xs font-mono text-fg-secondary">
            <SlidersHorizontal className="w-3.5 h-3.5 text-fg-secondary" />
            <span>TIMEFRAME WINDOW:</span>
          </div>
          <div className="flex gap-1 bg-bg-base p-0.5 rounded-ui border border-border">
            {DAY_OPTIONS.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className={`px-2.5 py-1 text-xs font-mono rounded-ui transition-all duration-150 ${
                  days === d
                    ? 'bg-accent text-accent-foreground font-bold'
                    : 'text-fg-muted hover:text-fg-primary'
                }`}
              >
                {d}D
              </button>
            ))}
          </div>
        </div>

        <PageState loading={loading} error={error} empty={!loading && !data}>
          {data ? (
            <div className="space-y-5">
              {/* Funnel Metrics Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="animate-fade-slide-in" style={{ animationDelay: '0ms' }}>
                  <div className="bg-bg-surface p-4 rounded-card border border-border card-hover">
                    <div className="flex items-center gap-2 text-fg-muted mb-1">
                      <Zap className="w-3.5 h-3.5" />
                      <span className="text-[10px] font-mono font-semibold uppercase tracking-wider">TOTAL RAW SIGNALS</span>
                    </div>
                    <div className="text-2xl font-bold font-mono text-fg-primary tracking-tight tabular-nums">{formatNumber(detected)}</div>
                    <span className="text-[11px] font-mono text-fg-muted mt-0.5 block">Normalized from 8 feeds</span>
                  </div>
                </div>

                <div className="animate-fade-slide-in" style={{ animationDelay: '30ms' }}>
                  <div className="bg-bg-surface p-4 rounded-card border border-border card-hover">
                    <div className="flex items-center gap-2 text-fg-muted mb-1">
                      <Target className="w-3.5 h-3.5" />
                      <span className="text-[10px] font-mono font-semibold uppercase tracking-wider">OPPORTUNITIES WON</span>
                    </div>
                    <div className="text-2xl font-bold font-mono text-fg-primary tracking-tight tabular-nums">{formatNumber(won)}</div>
                    <span className="text-[11px] font-mono text-fg-muted mt-0.5 block">Terminal deal outcome</span>
                  </div>
                </div>

                <div className="animate-fade-slide-in" style={{ animationDelay: '60ms' }}>
                  <div className="bg-bg-surface p-4 rounded-card border border-border card-hover">
                    <div className="flex items-center gap-2 text-fg-muted mb-1">
                      <TrendingUp className="w-3.5 h-3.5" />
                      <span className="text-[10px] font-mono font-semibold uppercase tracking-wider">ALERT → WIN RATIO</span>
                    </div>
                    <div className="text-2xl font-bold font-mono text-fg-primary tracking-tight tabular-nums">{conversionRate}%</div>
                    <span className="text-[11px] font-mono text-fg-muted mt-0.5 block">High-precision threshold</span>
                  </div>
                </div>
              </div>

              {/* Conversion Funnel Breakdown */}
              <div className="bg-bg-surface p-5 rounded-card border border-border animate-fade-slide-in" style={{ animationDelay: '90ms' }}>
                <div className="flex items-center justify-between mb-5">
                  <h3 className="text-xs font-semibold uppercase text-fg-primary tracking-tight">Opportunity Lifecycle Funnel</h3>
                  <span className="text-[10px] font-mono text-fg-muted">Atomic State Transitions</span>
                </div>
                <div className="space-y-3.5">
                  {funnelSteps.map((step) => {
                    const pct = (step.value / maxFunnel) * 100;
                    return (
                      <div key={step.label} className="space-y-1 text-xs font-mono">
                        <div className="flex justify-between">
                          <span className="text-fg-secondary text-[11px]">{step.label}</span>
                          <span className="font-semibold text-fg-primary text-[11px] tabular-nums">{formatNumber(step.value)}</span>
                        </div>
                        <div className="h-2 bg-bg-base rounded-pill overflow-hidden border border-border">
                          <div
                            className="h-full rounded-pill transition-all duration-500 ease-out"
                            style={{
                              width: `${Math.max(1, pct)}%`,
                              backgroundColor: step.color,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Charts Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="min-h-[280px] animate-fade-slide-in" style={{ animationDelay: '120ms' }}>
                  <BandDistributionChart data={chartBandData.length > 0 ? chartBandData : undefined} />
                </div>
                <div className="min-h-[280px] animate-fade-slide-in" style={{ animationDelay: '150ms' }}>
                  <SourcePerformanceChart data={chartSourceData.length > 0 ? chartSourceData : undefined} />
                </div>
              </div>
            </div>
          ) : null}
        </PageState>
      </div>
    </Shell>
  );
}
