'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { AuthGuard } from '@/components/AuthGuard';
import { Shell } from '@/components/Shell';
import { PageState, EmptyState } from '@/components/StateViews';
import { RelativeTime } from '@/components/RelativeTime';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { api, ApiRequestError } from '@/lib/api';
import { escapeHtml, formatNumber } from '@/lib/format';
import type { LeadDetailResponse } from '@/lib/types';
import { ArrowLeft } from 'lucide-react';

const BAND_VARIANT: Record<string, 'critical' | 'hot' | 'review' | 'store'> = {
  CRITICAL: 'critical',
  HOT: 'hot',
  REVIEW: 'review',
  STORE_ONLY: 'store',
};

export default function LeadDetailPage() {
  return (
    <AuthGuard>
      <LeadDetailContent />
    </AuthGuard>
  );
}

function LeadDetailContent() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? '';

  const [data, setData] = useState<LeadDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.leadDetail(id);
      setData(res);
    } catch (err) {
      setError(
        err instanceof ApiRequestError
          ? err.status === 404
            ? 'Lead not found.'
            : err.message
          : 'Failed to load lead.',
      );
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const opp = data?.opportunity;

  return (
    <Shell title="Lead Detail" subtitle={id}>
      <div className="mb-4">
        <Link href="/leads" className="inline-flex items-center gap-1.5 text-xs text-fg-muted hover:text-accent transition-colors font-mono">
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to leads
        </Link>
      </div>

      <PageState loading={loading} error={error} empty={!loading && !opp}>
        {opp ? (
          <>
            <div className="bg-bg-surface rounded-card border border-border p-6 mb-5">
              <div className="flex items-center gap-2 mb-4 flex-wrap">
                <Badge variant={BAND_VARIANT[opp.current_band] ?? 'neutral'}>
                  {opp.current_band}
                </Badge>
                <Badge variant="neutral">{opp.status}</Badge>
                {opp.saved && <Badge variant="success">Saved</Badge>}
                <span className="ml-auto text-fg-muted text-xs">
                  Fast score: <span className="font-mono text-fg-primary tabular-nums">{formatNumber(opp.current_fast_score)}</span>
                </span>
              </div>

              {opp.title && <h3 className="text-sm font-semibold text-fg-primary mb-3">{opp.title}</h3>}

              {opp.canonical_text ? (
                <p className="text-fg-secondary text-sm whitespace-pre-wrap leading-relaxed">
                  {opp.canonical_text}
                </p>
              ) : (
                <p className="text-fg-muted text-sm">No canonical text available.</p>
              )}

              <div className="mt-5 pt-4 border-t border-border grid grid-cols-2 gap-4 text-xs">
                <div>
                  <span className="text-[10px] font-mono text-fg-muted uppercase tracking-wider block mb-0.5">ID</span>
                  <span className="font-mono text-fg-secondary">{opp.id}</span>
                </div>
                <div>
                  <span className="text-[10px] font-mono text-fg-muted uppercase tracking-wider block mb-0.5">First published</span>
                  <span className="font-mono text-fg-secondary"><RelativeTime value={opp.first_published_at} /></span>
                </div>
                <div>
                  <span className="text-[10px] font-mono text-fg-muted uppercase tracking-wider block mb-0.5">First detected</span>
                  <span className="font-mono text-fg-secondary"><RelativeTime value={opp.first_detected_at} /></span>
                </div>
                <div>
                  <span className="text-[10px] font-mono text-fg-muted uppercase tracking-wider block mb-0.5">Alerted at</span>
                  <span className="font-mono text-fg-secondary">
                    {opp.alerted_at ? <RelativeTime value={opp.alerted_at} /> : <span className="text-fg-faint">Not alerted</span>}
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Observations */}
              <div className="bg-bg-surface rounded-card border border-border p-5">
                <h3 className="text-xs font-semibold uppercase tracking-tight text-fg-primary mb-4">
                  Observations ({data?.observations.length ?? 0})
                </h3>
                {data?.observations.length ? (
                  <div className="space-y-3">
                    {data.observations.map((obs) => (
                      <div key={obs.id} className="bg-bg-base rounded-ui p-3 border border-border">
                        <div className="flex items-center gap-2 mb-2 flex-wrap">
                          <Badge variant="neutral">{obs.connector_type}</Badge>
                          {obs.author_handle && (
                            <span className="font-mono text-fg-muted text-[11px]">@{obs.author_handle}</span>
                          )}
                          <span className="ml-auto text-fg-faint text-[11px]">
                            <RelativeTime value={obs.connector_received_at} tick={false} />
                          </span>
                        </div>
                        {obs.source_url && (
                          <div className="mb-2">
                            <a href={obs.source_url} target="_blank" rel="noopener noreferrer nofollow" className="text-accent text-[11px] hover:underline">
                              source ↗
                            </a>
                          </div>
                        )}
                        {obs.canonical_text ? (
                          <p className="text-fg-secondary text-xs whitespace-pre-wrap leading-relaxed">
                            {obs.canonical_text}
                          </p>
                        ) : (
                          <span className="text-fg-faint text-xs">No text captured.</span>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <span className="text-fg-muted text-xs">No observations recorded.</span>
                )}
              </div>

              {/* Scores + Notifications */}
              <div className="space-y-5">
                <div className="bg-bg-surface rounded-card border border-border p-5">
                  <h3 className="text-xs font-semibold uppercase tracking-tight text-fg-primary mb-4">
                    Scores ({data?.scores.length ?? 0})
                  </h3>
                  {data?.scores.length ? (
                    <div className="overflow-hidden rounded-ui border border-border">
                      <table className="w-full text-xs">
                        <thead className="bg-bg-elevated/50 text-fg-muted font-mono uppercase tracking-wider text-[10px]">
                          <tr>
                            <th className="py-2 px-3 text-left">Band</th>
                            <th className="py-2 px-3 text-right">Score</th>
                            <th className="py-2 px-3 text-left">When</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/50">
                          {data.scores.map((s) => (
                            <tr key={s.id} className="hover:bg-bg-elevated/30 transition-colors">
                              <td className="py-2 px-3">
                                {s.band ? (
                                  <Badge variant={BAND_VARIANT[s.band] ?? 'neutral'}>{s.band}</Badge>
                                ) : (
                                  <span className="text-fg-faint">—</span>
                                )}
                              </td>
                              <td className="py-2 px-3 text-right font-mono text-fg-primary tabular-nums">{formatNumber(s.fast_score)}</td>
                              <td className="py-2 px-3 text-fg-muted font-mono"><RelativeTime value={s.created_at} tick={false} /></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <span className="text-fg-muted text-xs">No scores recorded.</span>
                  )}
                </div>

                <div className="bg-bg-surface rounded-card border border-border p-5">
                  <h3 className="text-xs font-semibold uppercase tracking-tight text-fg-primary mb-4">
                    Notifications ({data?.notifications.length ?? 0})
                  </h3>
                  {data?.notifications.length ? (
                    <div className="overflow-hidden rounded-ui border border-border">
                      <table className="w-full text-xs">
                        <thead className="bg-bg-elevated/50 text-fg-muted font-mono uppercase tracking-wider text-[10px]">
                          <tr>
                            <th className="py-2 px-3 text-left">Channel</th>
                            <th className="py-2 px-3 text-left">Status</th>
                            <th className="py-2 px-3 text-left">When</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/50">
                          {data.notifications.map((n) => (
                            <tr key={n.id} className="hover:bg-bg-elevated/30 transition-colors">
                              <td className="py-2 px-3 font-mono text-fg-secondary">{n.channel ?? '—'}</td>
                              <td className="py-2 px-3">
                                <Badge variant={n.status === 'SENT' ? 'success' : n.status === 'FAILED' ? 'error' : 'neutral'}>
                                  {n.status ?? '—'}
                                </Badge>
                              </td>
                              <td className="py-2 px-3 text-fg-muted font-mono"><RelativeTime value={n.telegram_accepted_at ?? n.created_at} tick={false} /></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <span className="text-fg-muted text-xs">No notifications sent.</span>
                  )}
                </div>
              </div>
            </div>
          </>
        ) : null}
      </PageState>
    </Shell>
  );
}
