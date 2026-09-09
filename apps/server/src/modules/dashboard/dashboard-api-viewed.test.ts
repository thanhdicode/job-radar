import { describe, expect, it, vi } from 'vitest';
import Fastify from 'fastify';
import { registerDashboardApiRoutes } from './dashboard-api.js';

function makeContext() {
  return {
    pool: { query: vi.fn() },
    workspaceId: '00000000-0000-0000-0000-000000000001',
    logger: { error: vi.fn() },
    sessionSecret: 'test-session-secret',
    adminEmail: 'admin@example.com',
    adminPasswordHash: 'not-used',
  } as never;
}

describe('dashboard viewed endpoint', () => {
  it('requires an authenticated dashboard session', async () => {
    const app = Fastify();
    const ctx = makeContext();
    registerDashboardApiRoutes(app, ctx);

    const response = await app.inject({ method: 'POST', url: '/api/leads/00000000-0000-0000-0000-000000000001/viewed' });

    expect(response.statusCode).toBe(401);
    await app.close();
  });
});
