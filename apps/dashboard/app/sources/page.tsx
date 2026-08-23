'use client';

import { useCallback, useEffect, useState } from 'react';
import { AuthGuard } from '@/components/AuthGuard';
import { Shell } from '@/components/Shell';
import { PageState, EmptyState } from '@/components/StateViews';
import { RelativeTime } from '@/components/RelativeTime';
import { Badge } from '@/components/ui/Badge';
import { api, ApiRequestError } from '@/lib/api';
import type { SourcesResponse } from '@/lib/types';
import { Radio } from 'lucide-react';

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
        {sources.length === 0 ? (
          <EmptyState message="No sources configured." />
        ) : (
          <>
            <div className="bg-bg-surface rounded-card border border-border overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-bg-surface/95 backdrop-blur-sm border-b border-border text-fg-muted font-mono uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="py-2.5 px-4">Connector</th>
                      <th className="py-2.5 px-4">Name</th>
                      <th className="py-2.5 px-4">Enabled</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4">Access basis</th>
                      <th className="py-2.5 px-4">Reviewed</th>
                      <th className="py-2.5 px-4">Last event</th>
                      <th className="py-2.5 px-4">Last success</th>
                      <th className="py-2.5 px-4">Last error</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50 font-sans">
                    {sources.map((s) => {
                      const errRecent =
                        s.lastErrorAt &&
                        (!s.lastSuccessAt || new Date(s.lastErrorAt) > new Date(s.lastSuccessAt));
                      const statusVariant =
                        s.status === 'healthy'
                          ? 'success'
                          : s.status === 'degraded' || errRecent
                            ? 'warning'
                            : s.status === 'error'
                              ? 'error'
                              : 'neutral';
                      return (
                        <tr key={s.id} className="hover:bg-bg-elevated/50 transition-colors duration-100">
                          <td className="py-3 px-4 font-mono text-fg-secondary">{s.connectorType}</td>
                          <td className="py-3 px-4 text-fg-primary">{s.name}</td>
                          <td className="py-3 px-4">
                            <Badge variant={s.enabled ? 'success' : 'neutral'}>
                              {s.enabled ? 'enabled' : 'disabled'}
                            </Badge>
                          </td>
                          <td className="py-3 px-4">
                            <Badge variant={statusVariant as 'success' | 'warning' | 'error' | 'neutral'}>
                              {s.status}
                            </Badge>
                          </td>
                          <td className="py-3 px-4 text-fg-muted">{s.accessBasis ?? '—'}</td>
                          <td className="py-3 px-4 text-fg-muted font-mono text-[11px]">
                            <RelativeTime value={s.accessReviewedAt} tick={false} />
                          </td>
                          <td className="py-3 px-4 text-fg-muted font-mono text-[11px]">
                            <RelativeTime value={s.lastEventAt} tick={false} />
                          </td>
                          <td className="py-3 px-4 text-fg-muted font-mono text-[11px]">
                            <RelativeTime value={s.lastSuccessAt} tick={false} />
                          </td>
                          <td className="py-3 px-4">
                            {s.lastErrorAt ? (
                              <span className="inline-flex items-center text-status-error bg-status-error/10 px-2 py-0.5 rounded-pill text-[11px] font-mono">
                                <RelativeTime value={s.lastErrorAt} tick={false} />
                              </span>
                            ) : (
                              <span className="text-fg-faint">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
            <p className="text-fg-muted mt-3 text-xs">
              Credentials and config JSON are never exposed to the dashboard.
            </p>
          </>
        )}
      </PageState>
    </Shell>
  );
}
