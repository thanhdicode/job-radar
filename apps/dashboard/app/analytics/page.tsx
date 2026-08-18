'use client';

import { useCallback, useEffect, useState } from 'react';
import { AuthGuard } from '@/components/AuthGuard';
import { Shell } from '@/components/Shell';
import { PageState } from '@/components/StateViews';
import { api, ApiRequestError } from '@/lib/api';
import { bandClass, formatNumber } from '@/lib/format';
import type { AnalyticsResponse } from '@/lib/types';

const DAY_OPTIONS = [7, 14, 30, 60, 90] as const;

export default function AnalyticsPage() {
  return (
    <AuthGuard>
      <AnalyticsContent />
    </AuthGuard>
  );
}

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
    const n = typeof v === 'string' ? Number(v) : (v ?? 0);
    return Number.isNaN(n) ? 0 : n;
  };

  const funnel = data?.funnel;
  const detected = toNum(funnel?.detected);
  const alerted = toNum(funnel?.alerted);
  const saved = toNum(funnel?.saved);
  const contacted = toNum(funnel?.contacted);
  const won = toNum(funnel?.won);
  const lost = toNum(funnel?.lost);

  const funnelSteps = [
    { label: 'Detected', value: detected, color: 'var(--accent)' },
    { label: 'Alerted', value: alerted, color: '#7c5cff' },
    { label: 'Saved', value: saved, color: '#3ecf8e' },
    { label: 'Contacted', value: contacted, color: '#ffb454' },
    { label: 'Won', value: won, color: '#3ecf8e' },
    { label: 'Lost', value: lost, color: '#ff5c5c' },
  ];
  const maxFunnel = Math.max(1, ...funnelSteps.map((s) => s.value));

  const bySource = data?.bySource ?? [];
  const maxSource = Math.max(1, ...bySource.map((s) => s.count));

  const byBand = data?.byBand ?? [];
  const totalBand = byBand.reduce((sum, b) => sum + b.count, 0);

  return (
    <Shell title="Analytics" subtitle={`Last ${days} days`}>
      <div className="filters">
        <div className="field">
          <label htmlFor="d-days">Range</label>
          <select id="d-days" value={days} onChange={(e) => setDays(Number(e.target.value))}>
            {DAY_OPTIONS.map((d) => (
              <option key={d} value={d}>
                Last {d} days
              </option>
            ))}
          </select>
        </div>
      </div>

      <PageState loading={loading} error={error} empty={!loading && !data}>
        {data ? (
          <>
            <div className="card" style={{ marginBottom: 16 }}>
              <div className="card-title">Funnel</div>
              <div className="col">
                {funnelSteps.map((step) => {
                  const pct = (step.value / maxFunnel) * 100;
                  const conv = detected > 0 ? (step.value / detected) * 100 : 0;
                  return (
                    <div key={step.label} className="col" style={{ gap: 4 }}>
                      <div className="row">
                        <span style={{ width: 90 }}>{step.label}</span>
                        <span className="spacer" />
                        <span className="mono">{formatNumber(step.value)}</span>
                        <span className="faint" style={{ fontSize: 11.5, minWidth: 48, textAlign: 'right' }}>
                          {conv.toFixed(1)}%
                        </span>
                      </div>
                      <div className="bar-track">
                        <div className="bar-fill" style={{ width: `${pct}%`, background: step.color }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-2">
              <div className="card">
                <div className="card-title">By source</div>
                {bySource.length === 0 ? (
                  <span className="faint">No observations in range.</span>
                ) : (
                  <div className="col">
                    {bySource.map((s) => {
                      const pct = (s.count / maxSource) * 100;
                      return (
                        <div key={s.source} className="col" style={{ gap: 4 }}>
                          <div className="row">
                            <span className="mono">{s.source}</span>
                            <span className="spacer" />
                            <span className="mono">{formatNumber(s.count)}</span>
                          </div>
                          <div className="bar-track">
                            <div className="bar-fill" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="card">
                <div className="card-title">By band</div>
                {byBand.length === 0 ? (
                  <span className="faint">No leads in range.</span>
                ) : (
                  <div className="col">
                    {byBand.map((b) => {
                      const pct = totalBand > 0 ? (b.count / totalBand) * 100 : 0;
                      return (
                        <div key={b.band} className="col" style={{ gap: 4 }}>
                          <div className="row">
                            <span className={`badge ${bandClass(b.band)}`}>{b.band}</span>
                            <span className="spacer" />
                            <span className="mono">{formatNumber(b.count)}</span>
                          </div>
                          <div className="bar-track">
                            <div className="bar-fill" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </>
        ) : null}
      </PageState>
    </Shell>
  );
}
