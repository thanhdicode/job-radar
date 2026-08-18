import { describe, expect, it } from 'vitest';
import { createLogger } from '@job-radar/observability';
import { XRuleClient } from './x-rule-client.js';
import { XApiError, redactBearer } from './x-errors.js';
import type { CompiledXRule } from './x-types.js';

const signal = new AbortController().signal;
const logger = createLogger({ level: 'silent' });

function response(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json', ...(init.headers ?? {}) },
    ...init,
  });
}

function client(fetchImpl: typeof fetch): XRuleClient {
  return new XRuleClient(
    {
      apiBaseUrl: 'https://api.x.test',
      bearerToken: 'secret-token-value',
      requestTimeoutMs: 1000,
    },
    { fetchImpl, logger },
  );
}

const compiled: CompiledXRule = {
  localId: 'en:web:01',
  tag: 'jobradar:v1:en:web:01',
  value: '("need a website") -is:retweet',
  language: 'en',
  category: 'web',
  broadness: 'narrow',
  charCount: 30,
  phrases: ['need a website'],
};

describe('X rule client', () => {
  it('lists and mutates valid rules using bearer auth header', async () => {
    const calls: RequestInit[] = [];
    const c = client((async (_url, init) => {
      calls.push(init ?? {});
      return response({ data: [{ id: '1', value: compiled.value, tag: compiled.tag }] });
    }) as typeof fetch);

    const listed = await c.listRules(signal);
    const added = await c.addRules([compiled], signal);
    await c.deleteRules(['1'], signal);

    expect(listed).toHaveLength(1);
    expect(added).toHaveLength(1);
    expect(calls.every((call) => (call.headers as Record<string, string>).Authorization === 'Bearer secret-token-value')).toBe(true);
  });

  it.each([
    [401, 'AUTH_REQUIRED'],
    [403, 'FORBIDDEN'],
    [429, 'RATE_LIMITED'],
    [503, 'REMOTE_5XX'],
  ])('classifies HTTP %i', async (status, category) => {
    const c = client((async () => response({ error: 'nope' }, { status })) as typeof fetch);
    await expect(c.listRules(signal)).rejects.toMatchObject({
      info: { category },
    });
  });

  it('classifies malformed responses and network reset', async () => {
    const malformed = client((async () => new Response('{bad', { status: 200 })) as typeof fetch);
    await expect(malformed.listRules(signal)).rejects.toBeInstanceOf(XApiError);

    const network = client((async () => {
      throw new Error('ECONNRESET');
    }) as typeof fetch);
    await expect(network.listRules(signal)).rejects.toMatchObject({
      info: { category: 'TRANSIENT_NETWORK' },
    });
  });

  it('redacts bearer tokens from strings', () => {
    expect(redactBearer('Authorization: Bearer abc.def')).toBe('Authorization: Bearer [REDACTED]');
  });
});

