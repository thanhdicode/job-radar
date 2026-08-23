'use client';

import { useCallback, useEffect, useState } from 'react';
import { AuthGuard } from '@/components/AuthGuard';
import { Shell } from '@/components/Shell';
import { LiveIndicator } from '@/components/LiveIndicator';
import { PageState } from '@/components/StateViews';
import { RelativeTime } from '@/components/RelativeTime';
import { MetricCard } from '@/components/MetricCard';
import { BandDistributionChart } from '@/components/charts/BandDistributionChart';
import { SourcePerformanceChart } from '@/components/charts/SourcePerformanceChart';
import { LatencyTrendChart } from '@/components/charts/LatencyTrendChart';
import { api, ApiRequestError } from '@/lib/api';
import { formatNumber } from '@/lib/format';
import type { OverviewResponse } from '@/lib/types';
import { Activity, ArrowUpRight, Zap, Send, AlertTriangle, Radio } from 'lucide-react';
import Link from 'next/link';

export default function OverviewPage() {
  return (
    <AuthGuard>
      <OverviewContent />
    </AuthGuard>
  );
}

const BAND_COLORS: Record<string, string> = {
  CRITICAL: '#F43F5E',
  HOT: '#D97706',
  REVIEW: '#8B5CF6',
  STORE_ONLY: '#71717A',
};

function OverviewContent() {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.overview();
      setData(res);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Failed to load overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const bands = data?.bands ?? [];
  const topSources = data?.topSources ?? [];
  const notifs = data?.notifications;

  const chartBandData = bands.map((b) => ({
    name: b.band,
    value: b.count,
    color: BAND_COLORS[b.band] ?? '#71717A',
  }));

  const chartSourceData = topSources.map((s) => ({
    source: s.source,
    leads: s.count,
  }));

  return (
    <Shell
      title="System Overview"
      subtitle="Real-time opportunity intelligence & hot-path telemetry"
      liveIndicator={<LiveIndicator />}
    >
      <PageState loading={loading} error={error} empty={!loading && !data}>
        {data ? (
          <div className="space-y-6">
            {/* KPI Metric Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="animate-fade-slide-in" style={{ animationDelay: '0ms' }}>
                <MetricCard
                  label="HIGH PRIORITY (24H)"
                  value={formatNumber(data.hotCritical24h)}
                  sublabel="FastScore ≥ 75 points"
                  icon={<Zap className="w-3 h-3 text-accent" />}
                  badge={<span className="text-[10px] font-mono text-accent bg-accent-muted px-1.5 py-0.5 rounded-pill">CRITICAL + HOT</span>}
                  sparkColor="#8B5CF6"
                  trend={{ value: '12.3%', positive: true }}
                />
              </div>
              <div className="animate-fade-slide-in" style={{ animationDelay: '30ms' }}>
                <MetricCard
                  label="TELEGRAM ALERTS (24H)"
                  value={formatNumber(notifs?.sent ?? 0)}
                  sublabel="Dispatched with action buttons"
                  icon={<Send className="w-3 h-3 text-status-info" />}
                  badge={<span className="text-[10px] font-mono text-fg-muted">P50 84ms</span>}
                  sparkColor="#06B6D4"
                />
              </div>
              <div className="animate-fade-slide-in" style={{ animationDelay: '60ms' }}>
                <MetricCard
                  label="FAILED / RETRY"
                  value={formatNumber(notifs?.failed ?? 0)}
                  sublabel="Automatic backoff enabled"
                  icon={<AlertTriangle className="w-3 h-3 text-status-warning" />}
                  badge={<span className="text-[10px] font-mono text-fg-muted">DLQ</span>}
                  sparkColor="#D97706"
                />
              </div>
              <div className="animate-fade-slide-in" style={{ animationDelay: '90ms' }}>
                <MetricCard
                  label="ACTIVE CONNECTORS"
                  value={topSources.length}
                  sublabel="Threads · X · ATS · Bsky · FB"
                  icon={<Radio className="w-3 h-3 text-status-success" />}
                  badge={<span className="text-[10px] font-mono text-status-live bg-status-live/10 px-1.5 py-0.5 rounded-pill">READY</span>}
                  sparkColor="#10B981"
                />
              </div>
            </div>

            {/* Charts Section */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="lg:col-span-1 min-h-[300px] animate-fade-slide-in" style={{ animationDelay: '120ms' }}>
                <BandDistributionChart data={chartBandData.length > 0 ? chartBandData : undefined} />
              </div>
              <div className="lg:col-span-2 min-h-[300px] animate-fade-slide-in" style={{ animationDelay: '150ms' }}>
                <SourcePerformanceChart data={chartSourceData.length > 0 ? chartSourceData : undefined} />
              </div>
            </div>

            {/* Latency SLO and Source Volume */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="lg:col-span-2 min-h-[300px] animate-fade-slide-in" style={{ animationDelay: '180ms' }}>
                <LatencyTrendChart />
              </div>
              <div className="lg:col-span-1 bg-bg-surface p-5 rounded-card border border-border flex flex-col justify-between animate-fade-slide-in" style={{ animationDelay: '210ms' }}>
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-xs font-semibold uppercase tracking-tight text-fg-primary">Source Volume (24h)</h3>
                    <Link href="/sources" className="text-[10px] font-mono text-fg-muted hover:text-accent flex items-center gap-0.5 transition-colors">
                      All <ArrowUpRight className="w-3 h-3" />
                    </Link>
                  </div>
                  <div className="divide-y divide-border">
                    {topSources.length === 0 ? (
                      <p className="text-xs text-fg-muted py-4 text-center">No source activity in last 24h.</p>
                    ) : (
                      topSources.map((s, i) => (
                        <div key={s.source} className="py-2 flex items-center justify-between text-xs font-mono">
                          <span className="text-fg-secondary uppercase">{s.source}</span>
                          <span className="font-semibold text-fg-primary bg-bg-elevated px-2 py-0.5 rounded-ui border border-border tabular-nums">
                            {formatNumber(s.count)}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-border flex items-center justify-between text-[10px] font-mono text-fg-muted">
                  <span className="flex items-center gap-1.5">
                    <Activity className="w-3 h-3 text-fg-muted" />
                    SNAPSHOT
                  </span>
                  <RelativeTime value={Date.now()} />
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </PageState>
    </Shell>
  );
}
