/**
 * Thin fetch wrapper for the Job Radar control-plane API.
 *
 * All requests go through the Next.js rewrite proxy (/api/* -> server), so the
 * browser never holds server credentials. The session cookie is HTTP-only and
 * sent automatically by the browser via `credentials: 'include'`.
 */

import type {
  AnalyticsResponse,
  ApiError,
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
    super(message ?? code);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init?.headers ?? {}),
      },
    });
  } catch (err) {
    throw new ApiRequestError(
      0,
      'NETWORK_ERROR',
      err instanceof Error ? err.message : 'Network request failed',
    );
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  const body = text ? safeParse(text) : null;

  if (!res.ok) {
    const err = body as ApiError | null;
    throw new ApiRequestError(
      res.status,
      err?.error ?? 'HTTP_ERROR',
      err?.message ?? `Request failed with status ${res.status}`,
    );
  }

  return body as T;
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
    logout: () =>
      request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  },

  overview: () => request<OverviewResponse>('/api/overview'),

  leads: (params: {
    page?: number;
    limit?: number;
    band?: string;
    source?: string;
    status?: string;
    q?: string;
  } = {}) => {
    const sp = new URLSearchParams();
    if (params.page) sp.set('page', String(params.page));
    if (params.limit) sp.set('limit', String(params.limit));
    if (params.band) sp.set('band', params.band);
    if (params.source) sp.set('source', params.source);
    if (params.status) sp.set('status', params.status);
    if (params.q) sp.set('q', params.q);
    const qs = sp.toString();
    return request<LeadsResponse>(`/api/leads${qs ? `?${qs}` : ''}`);
  },

  leadDetail: (id: string) => request<LeadDetailResponse>(`/api/leads/${encodeURIComponent(id)}`),

  sources: () => request<SourcesResponse>('/api/sources'),

  analytics: (days = 30) =>
    request<AnalyticsResponse>(`/api/analytics?days=${encodeURIComponent(String(days))}`),

  devices: () => request<DevicesResponse>('/api/devices'),
};
