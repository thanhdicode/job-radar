import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import { registerFbBrowserWebhookRoute } from './fb-browser-webhook.js';

const validPayload = {
  schema_version: 1,
  source_id: 'facebook_browser',
  posts: [],
};

function createLogger() {
  return { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() } as never;
}

describe('Facebook crawler webhook authentication and delivery', () => {
  it('rejects requests without the configured secret', async () => {
    const app = Fastify();
    const connector = { ingestWebhookPayload: vi.fn() };
    registerFbBrowserWebhookRoute(app, {
      connector: connector as never,
      logger: createLogger(),
      webhookSecret: 'test-webhook-secret',
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/internal/fb-event',
      payload: validPayload,
    });

    expect(response.statusCode).toBe(401);
    expect(connector.ingestWebhookPayload).not.toHaveBeenCalled();
    await app.close();
  });

  it('passes an authenticated payload to the connector', async () => {
    const app = Fastify();
    const connector = {
      ingestWebhookPayload: vi.fn().mockResolvedValue({
        received: 0,
        ingested: 0,
        duplicates: 0,
        suppressed: 0,
        errors: 0,
      }),
    };
    registerFbBrowserWebhookRoute(app, {
      connector: connector as never,
      logger: createLogger(),
      webhookSecret: 'test-webhook-secret',
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/internal/fb-event',
      headers: { 'x-openjob-fb-webhook-secret': 'test-webhook-secret' },
      payload: validPayload,
    });

    expect(response.statusCode).toBe(200);
    expect(connector.ingestWebhookPayload).toHaveBeenCalledOnce();
    await app.close();
  });

  it('returns a retryable status when any post fails to ingest', async () => {
    const app = Fastify();
    const connector = {
      ingestWebhookPayload: vi.fn().mockResolvedValue({
        received: 2,
        ingested: 1,
        duplicates: 0,
        suppressed: 0,
        errors: 1,
      }),
    };
    registerFbBrowserWebhookRoute(app, {
      connector: connector as never,
      logger: createLogger(),
      webhookSecret: 'test-webhook-secret',
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/internal/fb-event',
      headers: { 'x-openjob-fb-webhook-secret': 'test-webhook-secret' },
      payload: validPayload,
    });

    expect(response.statusCode).toBe(502);
    expect(response.json()).toMatchObject({ ok: false, errors: 1 });
    await app.close();
  });
});
