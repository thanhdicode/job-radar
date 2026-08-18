import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ThreadsClient } from './threads-client.js';
import { ThreadsApiError } from './threads-errors.js';
import { parseThreadsSearchResponse } from './threads.types.js';

const VALID_RESPONSE = {
  data: [
    {
      id: 'p1',
      text: 'Cần người làm website, ib mình.',
      media_type: 'TEXT',
      permalink: 'https://www.threads.net/@u/post/p1',
      timestamp: '2026-08-12T08:00:00+0000',
      username: 'u',
      shortcode: 'p1',
      has_replies: false,
      is_quote_post: false,
      is_reply: false,
    },
  ],
  paging: { cursors: { before: 'b1', after: 'a1' } },
};

function makeClient(opts: { fetchImpl: typeof fetch; maxRetries?: number; timeoutMs?: number }): ThreadsClient {
  return new ThreadsClient(
    {
      apiBaseUrl: 'https://graph.threads.net',
      apiVersion: 'v1.0',
      accessToken: 'test-token-123456',
      requestTimeoutMs: opts.timeoutMs ?? 5000,
      maxRetries: opts.maxRetries ?? 0,
    },
    { fetchImpl: opts.fetchImpl },
  );
}

function jsonResponse(body: unknown, init: { status: number; headers?: Record<string, string> } = { status: 200 }): Response {
  const headers = new Headers(init.headers);
  headers.set('content-type', 'application/json');
  return new Response(JSON.stringify(body), { status: init.status, headers });
}

function okResponse(body: unknown = VALID_RESPONSE): Response {
  return jsonResponse(body, { status: 200 });
}

const controller = () => new AbortController();

describe('ThreadsClient.keywordSearchOnce', () => {
  it('parses a valid response and returns posts + cursor', async () => {
    const fetchImpl = vi.fn(async () => okResponse()) as unknown as typeof fetch;
    const client = makeClient({ fetchImpl });
    const page = await client.keywordSearchOnce(
      { q: 'cần dev', searchType: 'RECENT', limit: 25 },
      controller().signal,
    );
    expect(page.posts).toHaveLength(1);
    expect(page.posts[0]!.id).toBe('p1');
    expect(page.cursorAfter).toBe('a1');
  });

  it('sends access_token, q, search_type, search_mode, limit and fields as query params', async () => {
    let capturedUrl = '';
    const fetchImpl = vi.fn(async (input: URL | string) => {
      capturedUrl = String(input);
      return okResponse();
    }) as unknown as typeof fetch;
    const client = makeClient({ fetchImpl });
    await client.keywordSearchOnce({ q: 'tìm dev', limit: 50 }, controller().signal);
    const u = new URL(capturedUrl);
    expect(u.searchParams.get('q')).toBe('tìm dev');
    expect(u.searchParams.get('search_type')).toBe('RECENT');
    expect(u.searchParams.get('search_mode')).toBe('KEYWORD');
    expect(u.searchParams.get('limit')).toBe('50');
    expect(u.searchParams.get('access_token')).toBe('test-token-123456');
    expect(u.searchParams.get('fields')).toContain('id');
    expect(u.searchParams.get('fields')).toContain('permalink');
  });

  it('handles optional fields missing (no permalink, no username)', async () => {
    const body = {
      data: [
        { id: 'p2', text: 'hello', timestamp: '2026-08-12T08:00:00+0000' },
      ],
    };
    const fetchImpl = vi.fn(async () => okResponse(body)) as unknown as typeof fetch;
    const client = makeClient({ fetchImpl });
    const page = await client.keywordSearchOnce({ q: 'x', limit: 10 }, controller().signal);
    expect(page.posts).toHaveLength(1);
    expect(page.posts[0]!.permalink).toBeUndefined();
    expect(page.posts[0]!.username).toBeUndefined();
  });

  it('handles an empty data array', async () => {
    const fetchImpl = vi.fn(async () => okResponse({ data: [] })) as unknown as typeof fetch;
    const client = makeClient({ fetchImpl });
    const page = await client.keywordSearchOnce({ q: 'x', limit: 10 }, controller().signal);
    expect(page.posts).toHaveLength(0);
    expect(page.cursorAfter).toBeNull();
  });

  it('throws a non-retryable AUTH_INVALID error on 401', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ error: { message: 'invalid token' } }, { status: 401 })) as unknown as typeof fetch;
    const client = makeClient({ fetchImpl });
    await expect(client.keywordSearchOnce({ q: 'x', limit: 10 }, controller().signal)).rejects.toMatchObject({
      info: { category: 'AUTH_INVALID', retryable: false, status: 401 },
    });
  });

  it('throws a non-retryable PERMISSION_DENIED error on 403', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({}, { status: 403 })) as unknown as typeof fetch;
    const client = makeClient({ fetchImpl });
    await expect(client.keywordSearchOnce({ q: 'x', limit: 10 }, controller().signal)).rejects.toMatchObject({
      info: { category: 'PERMISSION_DENIED', retryable: false, status: 403 },
    });
  });

  it('throws a retryable RATE_LIMITED error on 429 with Retry-After', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({}, { status: 429, headers: { 'retry-after': '5' } }),
    ) as unknown as typeof fetch;
    const client = makeClient({ fetchImpl });
    await expect(client.keywordSearchOnce({ q: 'x', limit: 10 }, controller().signal)).rejects.toMatchObject({
      info: { category: 'RATE_LIMITED', retryable: true, retryAfterSeconds: 5, status: 429 },
    });
  });

  it('throws a retryable REMOTE_5XX error on 503', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({}, { status: 503 })) as unknown as typeof fetch;
    const client = makeClient({ fetchImpl });
    await expect(client.keywordSearchOnce({ q: 'x', limit: 10 }, controller().signal)).rejects.toMatchObject({
      info: { category: 'REMOTE_5XX', retryable: true, status: 503 },
    });
  });

  it('throws a non-retryable REMOTE_4XX error on 400', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({}, { status: 400 })) as unknown as typeof fetch;
    const client = makeClient({ fetchImpl });
    await expect(client.keywordSearchOnce({ q: 'x', limit: 10 }, controller().signal)).rejects.toMatchObject({
      info: { category: 'REMOTE_4XX', retryable: false, status: 400 },
    });
  });

  it('throws a non-retryable PARSER_SCHEMA error on malformed payload', async () => {
    const fetchImpl = vi.fn(async () => okResponse({ not_data: [] })) as unknown as typeof fetch;
    const client = makeClient({ fetchImpl });
    await expect(client.keywordSearchOnce({ q: 'x', limit: 10 }, controller().signal)).rejects.toMatchObject({
      info: { category: 'PARSER_SCHEMA', retryable: false },
    });
  });

  it('does not include the access token in thrown error messages', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({}, { status: 401 })) as unknown as typeof fetch;
    const client = makeClient({ fetchImpl });
    let thrown: unknown;
    try {
      await client.keywordSearchOnce({ q: 'x', limit: 10 }, controller().signal);
    } catch (err) {
      thrown = err;
    }
    expect(thrown).toBeInstanceOf(ThreadsApiError);
    const str = JSON.stringify(thrown);
    expect(str).not.toContain('test-token-123456');
  });

  it('redacts the access token from safeRequestUrl', () => {
    const fetchImpl = vi.fn(async () => okResponse()) as unknown as typeof fetch;
    const client = makeClient({ fetchImpl });
    const safe = client.safeRequestUrl({ q: 'x', limit: 10 });
    expect(safe).not.toContain('test-token-123456');
    expect(safe).toContain('/keyword_search');
  });
});

describe('ThreadsClient.keywordSearch (retry)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it('retries a 503 then succeeds', async () => {
    const responses = [
      jsonResponse({}, { status: 503 }),
      okResponse(VALID_RESPONSE),
    ];
    let call = 0;
    const fetchImpl = vi.fn(async () => responses[call++] ?? okResponse()) as unknown as typeof fetch;
    const client = makeClient({ fetchImpl, maxRetries: 3 });
    const ac = new AbortController();
    const promise = client.keywordSearch({ q: 'x', limit: 10 }, ac.signal);
    promise.catch(() => {});
    // Advance fake timers past the backoff sleeps.
    await vi.advanceTimersByTimeAsync(5000);
    const page = await promise;
    expect(page.posts).toHaveLength(1);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('does NOT retry a 401 auth failure', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({}, { status: 401 })) as unknown as typeof fetch;
    const client = makeClient({ fetchImpl, maxRetries: 3 });
    const ac = new AbortController();
    await expect(client.keywordSearch({ q: 'x', limit: 10 }, ac.signal)).rejects.toMatchObject({
      info: { category: 'AUTH_INVALID' },
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('retries a 429 honoring Retry-After then succeeds', async () => {
    const responses = [
      jsonResponse({}, { status: 429, headers: { 'retry-after': '1' } }),
      okResponse(VALID_RESPONSE),
    ];
    let call = 0;
    const fetchImpl = vi.fn(async () => responses[call++] ?? okResponse()) as unknown as typeof fetch;
    const client = makeClient({ fetchImpl, maxRetries: 3 });
    const ac = new AbortController();
    const promise = client.keywordSearch({ q: 'x', limit: 10 }, ac.signal);
    promise.catch(() => {});
    await vi.advanceTimersByTimeAsync(2000);
    const page = await promise;
    expect(page.posts).toHaveLength(1);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('gives up after maxRetries on persistent 5xx', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({}, { status: 500 })) as unknown as typeof fetch;
    const client = makeClient({ fetchImpl, maxRetries: 2 });
    const ac = new AbortController();
    const promise = client.keywordSearch({ q: 'x', limit: 10 }, ac.signal);
    promise.catch(() => {});
    await vi.advanceTimersByTimeAsync(60000);
    await expect(promise).rejects.toMatchObject({ info: { category: 'REMOTE_5XX' } });
    expect(fetchImpl).toHaveBeenCalledTimes(3); // initial + 2 retries
  });

  it('retries a network error then succeeds', async () => {
    const responses: unknown[] = [new Error('network reset'), VALID_RESPONSE];
    let call = 0;
    const fetchImpl = vi.fn(async () => {
      const r = responses[call++];
      if (r instanceof Error) throw r;
      return okResponse(r);
    }) as unknown as typeof fetch;
    const client = makeClient({ fetchImpl, maxRetries: 3 });
    const ac = new AbortController();
    const promise = client.keywordSearch({ q: 'x', limit: 10 }, ac.signal);
    promise.catch(() => {});
    await vi.advanceTimersByTimeAsync(5000);
    const page = await promise;
    expect(page.posts).toHaveLength(1);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});

describe('parseThreadsSearchResponse', () => {
  it('rejects an object missing data', () => {
    expect(() => parseThreadsSearchResponse({ paging: {} })).toThrow();
  });

  it('accepts a payload with extra unknown fields on posts (passthrough)', () => {
    const page = parseThreadsSearchResponse({
      data: [{ id: 'p9', timestamp: '2026-08-12T08:00:00+0000', newField: 'x' }],
    });
    expect(page.posts[0]!.id).toBe('p9');
  });
});
