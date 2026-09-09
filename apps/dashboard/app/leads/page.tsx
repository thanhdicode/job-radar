'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AuthGuard } from '@/components/AuthGuard';
import { Shell } from '@/components/Shell';
import { PageState, EmptyState } from '@/components/StateViews';
import { RelativeTime } from '@/components/RelativeTime';
import { LeadDetailModal, type LeadDetailItem } from '@/components/LeadDetailModal';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { api, ApiRequestError } from '@/lib/api';
import { formatNumber, truncate } from '@/lib/format';
import type { LeadsResponse, LeadRow } from '@/lib/types';
import { Search, RotateCcw, ChevronLeft, ChevronRight, Eye, Target, ExternalLink } from 'lucide-react';

const BANDS = ['', 'CRITICAL', 'HOT', 'REVIEW', 'STORE_ONLY'];
const STATUSES = ['', 'NEW', 'CONTACTED', 'WON', 'LOST', 'ARCHIVED'];
const SOURCES = ['', 'threads', 'x', 'bluesky', 'mastodon', 'discord', 'telegram', 'ats', 'jobboard', 'jobspy', 'rss', 'reddit', 'facebook_browser', 'facebook_android'];
const SORTS = [
  { value: 'newest', label: 'NEWEST' },
  { value: 'score', label: 'SCORE' },
  { value: 'band', label: 'BAND' },
] as const;

const BAND_VARIANT: Record<string, 'critical' | 'hot' | 'review' | 'store'> = {
  CRITICAL: 'critical',
  HOT: 'hot',
  REVIEW: 'review',
  STORE_ONLY: 'store',
};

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

  const [selectedLead, setSelectedLead] = useState<LeadDetailItem | null>(null);

  const [band, setBand] = useState(searchParams.get('band') ?? '');
  const [source, setSource] = useState(searchParams.get('source') ?? 'facebook_browser');
  const [status, setStatus] = useState(searchParams.get('status') ?? '');
  const [qInput, setQInput] = useState(searchParams.get('q') ?? '');
  const [q, setQ] = useState(searchParams.get('q') ?? '');
  const [sort, setSort] = useState<'' | 'score' | 'band'>((searchParams.get('sort') as 'score' | 'band') ?? '');
  const page = Math.max(1, Number(searchParams.get('page') ?? 1));
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [freshCount, setFreshCount] = useState(0);

  // Live updates (1/2): SSE pushes 'leads' events when new opportunities land
  // (works on production Caddy). A banner appears — user clicks to load;
  // current filters/page stay intact.
  useEffect(() => {
    const es = new EventSource('/api/events/stream');
    const onLeads = (e: MessageEvent): void => {
      try {
        const data = JSON.parse(e.data) as { newCount?: number };
        if ((data.newCount ?? 0) > 0) setFreshCount((c) => c + (data.newCount ?? 0));
      } catch {
        /* ignore malformed frames */
      }
    };
    es.addEventListener('leads', onLeads as EventListener);
    return () => {
      es.removeEventListener('leads', onLeads as EventListener);
      es.close();
    };
  }, []);

  // Live updates (2/2): visibility-aware polling fallback. Some dev proxies
  // buffer SSE; polling guarantees the banner regardless of transport.
  const totalRef = useRef<number | null>(null);
  useEffect(() => {
    totalRef.current = data?.pagination.total ?? null;
  }, [data]);
  useEffect(() => {
    const tick = async (): Promise<void> => {
      if (document.hidden) return;
      try {
        const probe = await api.leads({ page: 1, limit: 1 });
        if (totalRef.current !== null && probe.pagination.total > totalRef.current) {
          setFreshCount((c) => Math.max(c, probe.pagination.total - totalRef.current!));
        }
      } catch {
        /* offline: silent, next tick retries */
      }
    };
    const id = setInterval(() => void tick(), 5_000);
    return () => clearInterval(id);
  }, []);

  // Debounced search: auto-apply 400ms after typing stops.
  useEffect(() => {
    const t = setTimeout(() => setQ(qInput), 400);
    return () => clearTimeout(t);
  }, [qInput]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.leads({
        page,
        limit: 20,
        band: band || undefined,
        source: source || undefined,
        status: status || undefined,
        q: q || undefined,
        sort: (sort || undefined) as 'newest' | 'score' | 'band' | undefined,
      });
      setData(res);
      setHasLoadedOnce(true);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Failed to load leads.');
    } finally {
      setLoading(false);
    }
  }, [page, band, source, status, q, sort]);

  useEffect(() => {
    void load();
    setFreshCount(0);
  }, [load]);

  const updateUrl = (patch: Record<string, string | number>) => {
    const sp = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === '' || v === 0) sp.delete(k);
      else sp.set(k, String(v));
    }
    if (!('page' in patch)) sp.delete('page');
    router.replace(`/leads${sp.toString() ? `?${sp}` : ''}`);
  };

  const pagination = data?.pagination;
  const leads = data?.leads ?? [];

  return (
    <Shell title="Opportunity Feed" subtitle="Normalized real-time stream across all monitored platforms">
      <div className="space-y-4">
        {/* Live new-leads banner — appears without any reload */}
        {freshCount > 0 ? (
          <button
            type="button"
            onClick={() => {
              setFreshCount(0);
              if (page !== 1) updateUrl({ page: 1 });
              else void load();
            }}
            className="w-full flex items-center justify-center gap-2 py-2 rounded-card border border-accent/40 bg-accent/10 text-xs font-mono text-accent hover:bg-accent/20 transition-colors animate-fade-slide-in"
          >
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-accent opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-accent" />
            </span>
            {freshCount} lead mới vừa về — bấm để tải
          </button>
        ) : null}

        {/* Command Filter Bar */}
        <div className="bg-bg-surface p-3 rounded-card border border-border flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-2 min-w-[130px]">
            <span className="text-[11px] font-mono text-fg-muted">BAND:</span>
            <select
              value={band}
              onChange={(e) => {
                setBand(e.target.value);
                updateUrl({ band: e.target.value });
              }}
              className="bg-bg-base border border-border rounded-ui px-2 py-1 text-xs text-fg-primary font-mono focus:outline-none focus:border-accent"
            >
              {BANDS.map((b) => (
                <option key={b} value={b}>
                  {b || 'ALL'}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 min-w-[130px]">
            <span className="text-[11px] font-mono text-fg-muted">SOURCE:</span>
            <select
              value={source}
              onChange={(e) => {
                setSource(e.target.value);
                updateUrl({ source: e.target.value });
              }}
              className="bg-bg-base border border-border rounded-ui px-2 py-1 text-xs text-fg-primary font-mono focus:outline-none focus:border-accent"
            >
              {SOURCES.map((s) => (
                <option key={s} value={s}>
                  {s ? s.toUpperCase() : 'ALL'}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 min-w-[130px]">
            <span className="text-[11px] font-mono text-fg-muted">STATUS:</span>
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                updateUrl({ status: e.target.value });
              }}
              className="bg-bg-base border border-border rounded-ui px-2 py-1 text-xs text-fg-primary font-mono focus:outline-none focus:border-accent"
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s || 'ALL'}
                </option>
              ))}
            </select>
          </div>

          <div className="flex-1 min-w-[220px] relative">
            <input
              type="search"
              placeholder="Search keyword, technology, or requirement… (auto-search)"
              value={qInput}
              onChange={(e) => {
                setQInput(e.target.value);
                if (e.target.value === '') setQ('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') setQ(qInput);
              }}
              className="w-full bg-bg-base border border-border rounded-ui pl-7 pr-3 py-1 text-xs text-fg-primary placeholder-fg-faint focus:outline-none focus:border-accent font-mono"
            />
            <Search className="w-3.5 h-3.5 text-fg-muted absolute left-2 top-1.5" />
            {loading && hasLoadedOnce ? (
              <span className="absolute right-2 top-1.5 w-3 h-3 border border-accent/30 border-t-accent rounded-full animate-spin" aria-label="refreshing" />
            ) : null}
          </div>

        <div className="flex items-center gap-2 min-w-[110px]">
          <span className="text-[11px] font-mono text-fg-muted">SORT:</span>
          <select
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as '' | 'score' | 'band');
              updateUrl({ sort: e.target.value });
            }}
            className="bg-bg-base border border-border rounded-ui px-2 py-1 text-xs text-fg-primary font-mono focus:outline-none focus:border-accent"
          >
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

          <div className="flex items-center gap-1.5">
            <Button variant="primary" size="sm" icon={<Search className="w-3 h-3" />} onClick={() => setQ(qInput)}>
              Filter
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={<RotateCcw className="w-3 h-3" />}
              onClick={() => {
                setBand('');
                setSource('');
                setStatus('');
                setQInput('');
                setQ('');
                setSort('');
                router.replace('/leads');
              }}
            />
          </div>
        </div>

        {/* Command Data Table */}
        <PageState loading={loading && !hasLoadedOnce} error={error} empty={!loading && leads.length === 0}>
          {leads.length === 0 ? (
            <EmptyState
              message="No leads match your filters."
              action={
                <Button variant="secondary" size="sm" onClick={() => router.replace('/leads')}>
                  Clear Filters
                </Button>
              }
            />
          ) : (
            <div
              className={`bg-bg-surface rounded-card border border-border overflow-hidden transition-opacity duration-200 ${loading ? 'opacity-50 pointer-events-none' : 'opacity-100'}`}
              aria-busy={loading}
            >
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-bg-surface/95 backdrop-blur-sm border-b border-border text-fg-muted font-mono uppercase tracking-wider text-[10px] sticky top-0">
                    <tr>
                      <th className="py-2.5 px-4 w-28">BAND</th>
                      <th className="py-2.5 px-4 w-16">SCORE</th>
                      <th className="py-2.5 px-4">NORMALIZED PAYLOAD</th>
                      <th className="py-2.5 px-4 w-24">STATUS</th>
                      <th className="py-2.5 px-4 w-32">DETECTED</th>
                      <th className="py-2.5 px-4 w-12 text-right">ACTION</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50 font-sans">
                    {leads.map((lead: LeadRow, i) => (
                      <tr key={lead.id} className="hover:bg-bg-elevated/50 transition-colors duration-100 group animate-fade-slide-in" style={{ animationDelay: `${i * 20}ms` }}>
                        <td className="py-3 px-4">
                          <Badge variant={BAND_VARIANT[lead.current_band] ?? 'neutral'}>
                            {lead.current_band}
                          </Badge>
                        </td>
                        <td className="py-3 px-4 font-mono font-bold text-fg-primary text-xs tabular-nums">
                          {formatNumber(lead.current_fast_score)}
                        </td>
                        <td className="py-3 px-4 max-w-xl">
                          <div className="flex flex-col gap-1">
                            <Link
                              href={`/leads/${encodeURIComponent(lead.id)}`}
                              className="font-medium text-fg-secondary group-hover:text-fg-primary transition-colors line-clamp-1 text-xs"
                            >
                              {lead.title || truncate(lead.canonical_text, 140) || lead.id}
                            </Link>
                            {lead.sources && lead.sources.length > 0 ? (
                              <div className="flex items-center gap-1 flex-wrap">
                                {lead.sources.slice(0, 4).map((src) => (
                                  <span
                                    key={src}
                                    className="text-[9px] font-mono uppercase tracking-wide px-1.5 py-0.5 rounded-ui bg-bg-elevated/70 text-fg-muted border border-border/60"
                                  >
                                    {src.replace('_', ' ')}
                                  </span>
                                ))}
                                {(lead.sources.length ?? 0) > 4 ? (
                                  <span className="text-[9px] font-mono text-fg-muted">
                                    +{lead.sources.length - 4}
                                  </span>
                                ) : null}
                                {(lead.source_refs?.length ?? 0) > 1 ? (
                                  <span
                                    className="text-[9px] font-mono text-accent"
                                    title={`Same job seen on ${lead.source_refs!.length} boards — merged into one lead`}
                                  >
                                    ⧉ {lead.source_refs!.length} boards
                                  </span>
                                ) : null}
                              </div>
                            ) : null}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <Badge variant="neutral">{lead.status}</Badge>
                        </td>
                        <td className="py-3 px-4 text-fg-muted font-mono text-[11px]">
                          <RelativeTime value={lead.first_detected_at} />
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-1 opacity-60 group-hover:opacity-100 transition-opacity">
                            {lead.canonical_url ? (
                              <a
                                href={lead.canonical_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => {
                                  void api.markLeadViewed(lead.id);
                                }}
                                className="flex items-center gap-1 px-1.5 py-1 text-[10px] font-mono uppercase tracking-wide text-accent hover:bg-accent/10 rounded-ui transition-colors"
                                title="Open the exact original post and mark this lead viewed"
                              >
                                <ExternalLink className="w-3 h-3" />
                                OPEN
                              </a>
                            ) : null}
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedLead({
                                  id: lead.id,
                                  band: lead.current_band,
                                  scoreTotal: lead.current_fast_score ?? undefined,
                                  textOriginal: lead.canonical_text ?? undefined,
                                  textNormalized: lead.canonical_text ?? undefined,
                                  createdAt: lead.first_detected_at ? new Date(lead.first_detected_at).toLocaleString() : undefined,
                                })
                              }
                              className="p-1 text-fg-muted hover:text-fg-primary hover:bg-bg-elevated rounded-ui transition-colors"
                              title="View lead details"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Pagination Controls */}
              {pagination ? (
                <div className="px-4 py-3 border-t border-border bg-bg-surface/50 flex items-center justify-between text-[11px] font-mono text-fg-muted">
                  <span>
                    {formatNumber(pagination.total)} items &middot; page {pagination.page}/{Math.max(1, pagination.totalPages)}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={pagination.page <= 1}
                      onClick={() => updateUrl({ page: Math.max(1, pagination.page - 1) })}
                      icon={<ChevronLeft className="w-3 h-3" />}
                    >
                      Prev
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={pagination.page >= pagination.totalPages}
                      onClick={() => updateUrl({ page: pagination.page + 1 })}
                    >
                      Next
                      <ChevronRight className="w-3 h-3" />
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </PageState>

        {/* Modal */}
        <LeadDetailModal
          isOpen={Boolean(selectedLead)}
          lead={selectedLead}
          onClose={() => setSelectedLead(null)}
        />
      </div>
    </Shell>
  );
}
