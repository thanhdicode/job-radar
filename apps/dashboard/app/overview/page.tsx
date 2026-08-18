'use client';

import { useCallback, useEffect, useState } from 'react';
import { AuthGuard } from '@/components/AuthGuard';
import { Shell } from '@/components/Shell';
import { LiveIndicator } from '@/components/LiveIndicator';
import { PageState } from '@/components/StateViews';
import { RelativeTime } from '@/components/RelativeTime';
import { api, ApiRequestError } from '@/lib/api';
import { bandClass, formatNumber } from '@/lib/format';
import type { OverviewResponse } from '@/lib/types';

export default function OverviewPage() {
  return (
    <AuthGuard>
      <OverviewContent />
    </AuthGuard>
  );
}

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
  const totalBand = bands.reduce((s, b) => s + b.count, 0);

  return (
    <Shell
      title="Overview"
      subtitle="Last 24 hours — control-plane snapshot"
      liveIndicator={<LiveIndicator />}
    >
      <PageState loading={loading} error={error} empty={!loading && !data}>
        {data ? (
          <>
            <div className="grid grid-4" style={{ marginBottom: 16 }}>
              <div className="card stat">
                <span className="stat-label">HOT / CRITICAL (24h)</span>
                <span className="stat-value" style={{ color: 'var(--warn)' }}>
                  {formatNumber(data.hotCritical24h)}
                </span>
              </div>
              <div className="card stat">
                <span className="stat-label">Notifications sent (24h)</span>
                <span className="stat-value" style={{ color: 'var(--ok)' }}>
                  {formatNumber(notifs?.sent)}
                </span>
              </div>
              <div className="card stat">
                <span className="stat-label">Notifications failed (24h)</span>
                <span className="stat-value" style={{ color: 'var(--danger)' }}>
                  {formatNumber(notifs?.failed)}
                </span>
              </div>
              <div className="card stat">
                <span className="stat-label">Total notifications (24h)</span>
                <span className="stat-value">{formatNumber(notifs?.total)}</span>
              </div>
            </div>

            <div className="grid grid-2">
              <div className="card">
                <div className="card-title">Leads by band (24h)</div>
                <div className="col">
                  {bands.length === 0 ? (
                    <span className="faint">No leads detected in the last 24h.</span>
                  ) : (
                    bands.map((b) => {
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
                    })
                  )}
                </div>
              </div>

              <div className="card">
                <div className="card-title">Top sources (24h)</div>
                <div className="table-wrap" style={{ border: 'none' }}>
                  <table>
                    <thead>
                      <tr>
                        <th>Source</th>
                        <th className="right">Observations</th>
                      </tr>
                    </thead>
                    <tbody>
                      {topSources.length === 0 ? (
                        <tr>
                          <td colSpan={2} className="faint">
                            No source activity in the last 24h.
                          </td>
                        </tr>
                      ) : (
                        topSources.map((s) => (
                          <tr key={s.source}>
                            <td className="mono">{s.source}</td>
                            <td className="right mono">{formatNumber(s.count)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="card" style={{ marginTop: 16 }}>
              <div className="card-title">Snapshot timestamp</div>
              <RelativeTime value={Date.now()} />
            </div>
          </>
        ) : null}
      </PageState>
    </Shell>
  );
}
