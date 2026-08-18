'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AuthGuard } from '@/components/AuthGuard';
import { Shell } from '@/components/Shell';
import { PageState } from '@/components/StateViews';
import { RelativeTime } from '@/components/RelativeTime';
import { api, ApiRequestError } from '@/lib/api';
import { bandClass, formatNumber, truncate } from '@/lib/format';
import type { LeadsResponse } from '@/lib/types';

const BANDS = ['', 'HOT', 'CRITICAL', 'WARM', 'COLD'];
const STATUSES = ['', 'NEW', 'CONTACTED', 'WON', 'LOST', 'ARCHIVED'];
const SOURCES = ['', 'threads', 'x', 'bluesky', 'mastodon', 'discord', 'telegram'];
const LIMIT = 20;

export default function LeadsPage() {
  return (
    <AuthGuard>
      <LeadsContent />
    </AuthGuard>
  );
}

function LeadsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [data, setData] = useState<LeadsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filter state, seeded from the URL so links/filters are shareable.
  const [band, setBand] = useState(searchParams.get('band') ?? '');
  const [source, setSource] = useState(searchParams.get('source') ?? '');
  const [status, setStatus] = useState(searchParams.get('status') ?? '');
  const [q, setQ] = useState(searchParams.get('q') ?? '');
  const page = Math.max(1, Number(searchParams.get('page') ?? 1));

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.leads({ page, limit: LIMIT, band, source, status, q });
      setData(res);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Failed to load leads.');
    } finally {
      setLoading(false);
    }
  }, [page, band, source, status, q]);

  useEffect(() => {
    void load();
  }, [load]);

  const updateUrl = (patch: Record<string, string | number>) => {
    const sp = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === '' || v === 0) sp.delete(k);
      else sp.set(k, String(v));
    }
    // Reset to page 1 whenever filters change (unless page explicitly patched).
    if (!('page' in patch)) sp.delete('page');
    router.replace(`/leads${sp.toString() ? `?${sp}` : ''}`);
  };

  const pagination = data?.pagination;
  const leads = data?.leads ?? [];

  return (
    <Shell title="Leads" subtitle="Detected opportunities across all sources">
      <div className="filters">
        <div className="field">
          <label htmlFor="f-band">Band</label>
          <select
            id="f-band"
            value={band}
            onChange={(e) => {
              setBand(e.target.value);
              updateUrl({ band: e.target.value });
            }}
          >
            {BANDS.map((b) => (
              <option key={b} value={b}>
                {b || 'All bands'}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="f-source">Source</label>
          <select
            id="f-source"
            value={source}
            onChange={(e) => {
              setSource(e.target.value);
              updateUrl({ source: e.target.value });
            }}
          >
            {SOURCES.map((s) => (
              <option key={s} value={s}>
                {s || 'All sources'}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="f-status">Status</label>
          <select
            id="f-status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              updateUrl({ status: e.target.value });
            }}
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s || 'All statuses'}
              </option>
            ))}
          </select>
        </div>

        <div className="field grow">
          <label htmlFor="f-q">Search text</label>
          <input
            id="f-q"
            type="search"
            placeholder="Search canonical text…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') updateUrl({ q });
            }}
          />
        </div>

        <button type="button" className="btn" onClick={() => updateUrl({ q })}>
          Search
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setBand('');
            setSource('');
            setStatus('');
            setQ('');
            router.replace('/leads');
          }}
        >
          Reset
        </button>
      </div>

      <PageState loading={loading} error={error} empty={!loading && leads.length === 0}>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Band</th>
                <th>Score</th>
                <th>Title / Text</th>
                <th>Status</th>
                <th>Detected</th>
                <th>Alerted</th>
              </tr>
            </thead>
            <tbody>
              {leads.map((lead) => (
                <tr key={lead.id}>
                  <td>
                    <span className={`badge ${bandClass(lead.current_band)}`}>
                      {lead.current_band}
                    </span>
                  </td>
                  <td className="mono">{formatNumber(lead.current_fast_score)}</td>
                  <td className="break">
                    <Link href={`/leads/${encodeURIComponent(lead.id)}`}>
                      {lead.title || truncate(lead.canonical_text, 100) || lead.id}
                    </Link>
                  </td>
                  <td>
                    <span className="badge badge-neutral">{lead.status}</span>
                  </td>
                  <td>
                    <RelativeTime value={lead.first_detected_at} />
                  </td>
                  <td>
                    {lead.alerted_at ? (
                      <RelativeTime value={lead.alerted_at} />
                    ) : (
                      <span className="faint">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {pagination ? (
            <div className="pagination">
              <span className="muted">
                {formatNumber(pagination.total)} result{pagination.total === 1 ? '' : 's'} ·
                page {pagination.page} of {Math.max(1, pagination.totalPages)}
              </span>
              <div className="pages">
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={pagination.page <= 1}
                  onClick={() => updateUrl({ page: Math.max(1, pagination.page - 1) })}
                >
                  ← Prev
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => updateUrl({ page: pagination.page + 1 })}
                >
                  Next →
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </PageState>
    </Shell>
  );
}
