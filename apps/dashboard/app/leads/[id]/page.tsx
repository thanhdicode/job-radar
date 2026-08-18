'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { AuthGuard } from '@/components/AuthGuard';
import { Shell } from '@/components/Shell';
import { PageState } from '@/components/StateViews';
import { RelativeTime } from '@/components/RelativeTime';
import { api, ApiRequestError } from '@/lib/api';
import { bandClass, escapeHtml, formatNumber } from '@/lib/format';
import type { LeadDetailResponse } from '@/lib/types';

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
      <div style={{ marginBottom: 12 }}>
        <Link href="/leads" className="btn btn-sm">
          ← Back to leads
        </Link>
      </div>

      <PageState loading={loading} error={error} empty={!loading && !opp}>
        {opp ? (
          <>
            <div className="card" style={{ marginBottom: 16 }}>
              <div className="row" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
                <span className={`badge ${bandClass(opp.current_band)}`}>
                  {opp.current_band}
                </span>
                <span className="badge badge-neutral">{opp.status}</span>
                {opp.saved ? <span className="badge badge-ok">Saved</span> : null}
                <span className="spacer" />
                <span className="muted">
                  Fast score: <span className="mono">{formatNumber(opp.current_fast_score)}</span>
                </span>
              </div>

              {opp.title ? <h3>{opp.title}</h3> : null}

              {opp.canonical_text ? (
                <p className="break" style={{ whiteSpace: 'pre-wrap', marginTop: 8 }}>
                  {opp.canonical_text}
                </p>
              ) : (
                <p className="faint">No canonical text available.</p>
              )}

              <dl className="kv" style={{ marginTop: 16 }}>
                <dt>ID</dt>
                <dd className="mono">{opp.id}</dd>
                <dt>First published</dt>
                <dd><RelativeTime value={opp.first_published_at} /></dd>
                <dt>First detected</dt>
                <dd><RelativeTime value={opp.first_detected_at} /></dd>
                <dt>Alerted at</dt>
                <dd>
                  {opp.alerted_at ? <RelativeTime value={opp.alerted_at} /> : <span className="faint">Not alerted</span>}
                </dd>
                <dt>Created</dt>
                <dd><RelativeTime value={opp.created_at} /></dd>
              </dl>
            </div>

            <div className="grid grid-2">
              <div className="card">
                <div className="card-title">Observations ({data?.observations.length ?? 0})</div>
                {data?.observations.length ? (
                  <div className="col">
                    {data.observations.map((obs) => (
                      <div key={obs.id} className="card" style={{ background: 'var(--bg)', padding: 12 }}>
                        <div className="row" style={{ marginBottom: 6, flexWrap: 'wrap' }}>
                          <span className="badge badge-neutral">{obs.connector_type}</span>
                          {obs.author_handle ? (
                            <span className="mono muted">@{obs.author_handle}</span>
                          ) : null}
                          <span className="spacer" />
                          <span className="faint" style={{ fontSize: 11.5 }}>
                            <RelativeTime value={obs.connector_received_at} tick={false} />
                          </span>
                        </div>
                        {obs.source_url ? (
                          <div style={{ marginBottom: 6 }}>
                            <a href={obs.source_url} target="_blank" rel="noopener noreferrer nofollow">
                              source ↗
                            </a>
                          </div>
                        ) : null}
                        {obs.canonical_text ? (
                          <p
                            className="break"
                            style={{ whiteSpace: 'pre-wrap', margin: 0 }}
                            // Text is untrusted social content; render as plain text, never raw HTML.
                            dangerouslySetInnerHTML={{ __html: escapeHtml(obs.canonical_text) }}
                          />
                        ) : (
                          <span className="faint">No text captured.</span>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <span className="faint">No observations recorded.</span>
                )}
              </div>

              <div className="col">
                <div className="card">
                  <div className="card-title">Scores ({data?.scores.length ?? 0})</div>
                  {data?.scores.length ? (
                    <table>
                      <thead>
                        <tr>
                          <th>Band</th>
                          <th className="right">Score</th>
                          <th>When</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.scores.map((s) => (
                          <tr key={s.id}>
                            <td>
                              {s.band ? (
                                <span className={`badge ${bandClass(s.band)}`}>{s.band}</span>
                              ) : (
                                <span className="faint">—</span>
                              )}
                            </td>
                            <td className="right mono">{formatNumber(s.fast_score)}</td>
                            <td><RelativeTime value={s.created_at} tick={false} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <span className="faint">No scores recorded.</span>
                  )}
                </div>

                <div className="card">
                  <div className="card-title">Notifications ({data?.notifications.length ?? 0})</div>
                  {data?.notifications.length ? (
                    <table>
                      <thead>
                        <tr>
                          <th>Channel</th>
                          <th>Status</th>
                          <th>When</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.notifications.map((n) => (
                          <tr key={n.id}>
                            <td className="mono">{n.channel ?? '—'}</td>
                            <td>
                              <span
                                className={`badge ${
                                  n.status === 'SENT'
                                    ? 'badge-ok'
                                    : n.status === 'FAILED'
                                      ? 'badge-danger'
                                      : 'badge-neutral'
                                }`}
                              >
                                {n.status ?? '—'}
                              </span>
                            </td>
                            <td><RelativeTime value={n.sent_at ?? n.created_at} tick={false} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <span className="faint">No notifications sent.</span>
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
