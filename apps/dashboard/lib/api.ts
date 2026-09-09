/**
 * Thin fetch wrapper for the Job Radar control-plane API.
 *
 * Mock data is ONLY served when NEXT_PUBLIC_DEMO_MODE=true (explicit opt-in
 * for standalone previews). In production the wrapper surfaces real errors —
 * never fake authenticated states or synthetic leads.
 */

import type {
  AnalyticsResponse,
  AuthStatus,
  DevicesResponse,
  LeadDetailResponse,
  LeadsResponse,
  OverviewResponse,
  SourcesResponse,
} from './types';

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message?: string) {
    super(message ?? `API request failed with status ${status} (${code})`);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
  }
}

const MOCK_OVERVIEW: OverviewResponse = {
  hotCritical24h: 38,
  notifications: {
    total: 142,
    sent: 139,
    failed: 3,
  },
  bands: [
    { band: 'CRITICAL', count: 12 },
    { band: 'HOT', count: 26 },
    { band: 'REVIEW', count: 48 },
    { band: 'STORE_ONLY', count: 96 },
  ],
  topSources: [
    { source: 'threads', count: 54 },
    { source: 'x', count: 42 },
    { source: 'bluesky', count: 28 },
    { source: 'ats', count: 85 },
    { source: 'facebook_browser', count: 64 },
    { source: 'discord', count: 19 },
  ],
};

const MOCK_LEADS: LeadsResponse = {
  leads: [
    {
      id: 'opp-001-react-dash',
      title: 'Cần dev làm landing page & dashboard Next.js bán hàng',
      canonical_text: 'Cần tuyển freelancer dev React / Next.js làm web bán mỹ phẩm + trang admin quản lý đơn hàng. Budget 15tr, cần hoàn thành trong 2 tuần. Ai nhận ib gửi portfolio giúp mình.',
      current_band: 'CRITICAL',
      current_fast_score: 95,
      status: 'NEW',
      first_published_at: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
      first_detected_at: new Date(Date.now() - 3 * 60 * 1000).toISOString(),
      alerted_at: new Date(Date.now() - 3 * 60 * 1000 + 120).toISOString(),
      saved: false,
      viewed_at: null,
      created_at: new Date(Date.now() - 3 * 60 * 1000).toISOString(),
    },
    {
      id: 'opp-002-ats-stripe',
      title: 'Contract Fullstack Engineer (Node.js/TypeScript)',
      canonical_text: 'Looking for a contractor to build custom billing integrations with Node.js and TypeScript. Remote, 3 months contract, immediate start. Apply or DM with rate.',
      current_band: 'HOT',
      current_fast_score: 82,
      status: 'CONTACTED',
      first_published_at: new Date(Date.now() - 20 * 60 * 1000).toISOString(),
      first_detected_at: new Date(Date.now() - 15 * 60 * 1000).toISOString(),
      alerted_at: new Date(Date.now() - 15 * 60 * 1000 + 95).toISOString(),
      saved: true,
      viewed_at: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
      created_at: new Date(Date.now() - 15 * 60 * 1000).toISOString(),
    },
    {
      id: 'opp-003-telegram-bot',
      title: 'Tìm người code bot Telegram automation trading view alert',
      canonical_text: 'Cần bạn dev viết bot Telegram bắt webhook từ TradingView đẩy lệnh. Yêu cầu có kinh nghiệm viết bot Telegram bằng Node.js / Python. Budget thỏa thuận, liên hệ qua tele @trader_vn.',
      current_band: 'HOT',
      current_fast_score: 88,
      status: 'NEW',
      first_published_at: new Date(Date.now() - 50 * 60 * 1000).toISOString(),
      first_detected_at: new Date(Date.now() - 42 * 60 * 1000).toISOString(),
      alerted_at: new Date(Date.now() - 42 * 60 * 1000 + 80).toISOString(),
      saved: false,
      viewed_at: null,
      created_at: new Date(Date.now() - 42 * 60 * 1000).toISOString(),
    },
    {
      id: 'opp-004-api-fix',
      title: 'Need urgent bug fix for Fastify backend payment webhook',
      canonical_text: 'Payment webhook failing in production on high volume. Need experienced backend engineer to fix race condition and add idempotency keys today. High hourly rate.',
      current_band: 'CRITICAL',
      current_fast_score: 92,
      status: 'WON',
      first_published_at: new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
      first_detected_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
      alerted_at: new Date(Date.now() - 2 * 3600 * 1000 + 110).toISOString(),
      saved: true,
      viewed_at: new Date(Date.now() - 1 * 3600 * 1000).toISOString(),
      created_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    },
    {
      id: 'opp-005-mobile-app',
      title: 'Tìm dev Flutter làm app đặt lịch hẹn dịch vụ',
      canonical_text: 'Cần team hoặc cá nhân làm app Flutter đặt lịch spa, backend đã có sẵn API. Cần giao diện đẹp, mượt. Budget 20-25tr. Ai làm được nhắn mình.',
      current_band: 'REVIEW',
      current_fast_score: 68,
      status: 'NEW',
      first_published_at: new Date(Date.now() - 5 * 3600 * 1000).toISOString(),
      first_detected_at: new Date(Date.now() - 4 * 3600 * 1000).toISOString(),
      alerted_at: null,
      saved: false,
      viewed_at: null,
      created_at: new Date(Date.now() - 4 * 3600 * 1000).toISOString(),
    },
  ],
  pagination: {
    page: 1,
    limit: 20,
    total: 5,
    totalPages: 1,
  },
};

const MOCK_ANALYTICS: AnalyticsResponse = {
  funnel: {
    detected: 850,
    alerted: 320,
    saved: 145,
    contacted: 88,
    won: 34,
    lost: 12,
  },
  bySource: [
    { source: 'ats', count: 280 },
    { source: 'threads', count: 210 },
    { source: 'facebook_browser', count: 165 },
    { source: 'x', count: 110 },
    { source: 'bluesky', count: 55 },
    { source: 'discord', count: 30 },
  ],
  byBand: [
    { band: 'CRITICAL', count: 65 },
    { band: 'HOT', count: 185 },
    { band: 'REVIEW', count: 280 },
    { band: 'STORE_ONLY', count: 320 },
  ],
};

const DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE === 'true';

/** True when the dashboard runs against mock data (explicit opt-in via env). */
export const isDemoMode = (): boolean => DEMO_MODE;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...init?.headers,
      },
      credentials: 'include',
    });
  } catch {
    if (DEMO_MODE) return mockFor<T>(path);
    throw new ApiRequestError(0, 'NETWORK_ERROR', 'Không thể kết nối tới máy chủ. Vui lòng thử lại sau.');
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  const body = text ? safeParse(text) : null;

  if (!res.ok) {
    // Demo mode keeps the standalone preview alive; production surfaces the error.
    if (DEMO_MODE && (res.status === 404 || res.status >= 500)) {
      return mockFor<T>(path);
    }

    const errBody = body as {
      error?: { code?: string; message?: string } | string;
    } | null;
    const rawError = errBody?.error;
    const code = typeof rawError === 'object' && rawError !== null ? (rawError.code ?? 'UNKNOWN_ERROR') : (typeof rawError === 'string' ? rawError : 'UNKNOWN_ERROR');
    const message = typeof rawError === 'object' && rawError !== null ? (rawError.message ?? res.statusText) : (typeof rawError === 'string' ? rawError.replace(/_/g, ' ').toLowerCase() : res.statusText);
    throw new ApiRequestError(res.status, code, message);
  }

  return body as T;
}

function mockFor<T>(path: string): T {
  if (path.startsWith('/api/overview')) return MOCK_OVERVIEW as T;
  if (path.startsWith('/api/leads')) return MOCK_LEADS as T;
  if (path.startsWith('/api/analytics')) return MOCK_ANALYTICS as T;
  if (path.startsWith('/api/auth/status')) return { authenticated: false } as T;
  throw new ApiRequestError(0, 'NETWORK_ERROR', 'Network connection failed');
}

function safeParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export const api = {
  auth: {
    status: () => request<AuthStatus>('/api/auth/status'),
    login: (email: string, password: string) =>
      request<{ ok: boolean }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      }),
    logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  },

  overview: () => request<OverviewResponse>('/api/overview'),

  leads: (params: {
    page?: number;
    limit?: number;
    band?: string;
    source?: string;
    status?: string;
    q?: string;
    sort?: 'newest' | 'score' | 'band';
  } = {}) => {
    const sp = new URLSearchParams();
    if (params.page) sp.set('page', String(params.page));
    if (params.limit) sp.set('limit', String(params.limit));
    if (params.band) sp.set('band', params.band);
    if (params.source) sp.set('source', params.source);
    if (params.status) sp.set('status', params.status);
    if (params.q) sp.set('q', params.q);
    if (params.sort && params.sort !== 'newest') sp.set('sort', params.sort);
    const qs = sp.toString();
    return request<LeadsResponse>(`/api/leads${qs ? `?${qs}` : ''}`);
  },

  leadDetail: (id: string) => request<LeadDetailResponse>(`/api/leads/${encodeURIComponent(id)}`),
  markLeadViewed: (id: string) =>
    request<{ ok: boolean; viewedAt: string }>(`/api/leads/${encodeURIComponent(id)}/viewed`, { method: 'POST' }),

  sources: () => request<SourcesResponse>('/api/sources'),

  analytics: (days = 30) =>
    request<AnalyticsResponse>(`/api/analytics?days=${encodeURIComponent(String(days))}`),

  devices: () => request<DevicesResponse>('/api/devices'),
};
