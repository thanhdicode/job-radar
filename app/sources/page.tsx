'use client';

import { useCallback, useEffect, useState } from 'react';
import { AuthGuard } from '@/components/AuthGuard';
import { Shell } from '@/components/Shell';
import { PageState } from '@/components/StateViews';
import { RelativeTime } from '@/components/RelativeTime';
import { api, ApiRequestError } from '@/lib/api';
import type { SourcesResponse } from '@/lib/types';

export default function SourcesPage() {
  return (
    <AuthGuard>
      <SourcesContent />
    </AuthGuard>
  );
}

function SourcesContent() {
  const [data, setData] = useState<SourcesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.sources();
      setData(res);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Failed to load sources.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const sources = data?.sources ?? [];

  return (
    <Shell title="Sources" subtitle="Connector health and access basis (read-only)">
      <PageState loading={loading} error={error} empty={!loading && sources.length === 0}>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Connector</th>
                <th>Name</th>
                <th>Enabled</th>
                <th>Status</th>
                <th>Access basis</th>
                <th>Reviewed</th>
                <th>Last event</th>
                <th>Last success</th>
                <th>Last error</th>
              </tr>
            </thead>
            <tbody>
              {sources.map((s) => {
                const errRecent =
                  s.lastErrorAt &&
                  (!s.lastSuccessAt || new Date(s.lastErrorAt) > new Date(s.lastSuccessAt));
                const statusBadge =
                  s.status === 'healthy'
                    ? 'badge-ok'
                    : s.status === 'degraded' || errRecent
                      ? 'badge-warn'
                      : s.status === 'error'
                        ? 'badge-danger'
                        : 'badge-neutral';
                return (
                  <tr key={s.id}>
                    <td className="mono">{s.connectorType}</td>
                    <td>{s.name}</td>
                    <td>
                      {s.enabled ? (
                        <span className="badge badge-ok">enabled</span>
                      ) : (
                        <span className="badge badge-neutral">disabled</span>
                      )}
                    </td>
                    <td>
                      <span className={`badge ${statusBadge}`}>{s.status}</span>
                    </td>
                    <td className="muted">{s.accessBasis ?? '—'}</td>
                    <td><RelativeTime value={s.accessReviewedAt} tick={false} /></td>
                    <td><RelativeTime value={s.lastEventAt} tick={false} /></td>
                    <td><RelativeTime value={s.lastSuccessAt} tick={false} /></td>
                    <td>
                      {s.lastErrorAt ? (
                        <span className="alert-error" style={{ display: 'inline-block', padding: '2px 8px' }}>
                          <RelativeTime value={s.lastErrorAt} tick={false} />
                        </span>
                      ) : (
                        <span className="faint">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="faint" style={{ marginTop: 12, fontSize: 12 }}>
          Credentials and config JSON are never exposed to the dashboard.
        </p>
      </PageState>
    </Shell>
  );
}
