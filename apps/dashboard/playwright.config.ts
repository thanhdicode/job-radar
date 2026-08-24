import { defineConfig } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Surface admin credentials from the repo .env for the auth tests (values
// never leave the test process).
try {
  const envPath = resolve(__dirname, '../../.env');
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    const key = m?.[1];
    if (key !== undefined && !(key in process.env)) process.env[key] = m?.[2] ?? '';
  }
  process.env.E2E_ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? '';
  process.env.E2E_ADMIN_PASSWORD = process.env.ADMIN_PASSWORD_BOOTSTRAP ?? '';
} catch {
  // .env missing — auth tests will fail loudly below
}

/**
 * OpenJob dashboard E2E suite.
 *
 * Boots the REAL stack: Fastify API (port 4010, reads repo .env via
 * loadLocalEnv) + Next.js dev server (port 3001) with same-origin rewrites
 * to the API — mirroring the production Caddy layout. Port 4010 (not 4000):
 * local machines commonly run unrelated tooling on 4000 and a squatter
 * silently breaks every API call through the rewrites.
 *
 * Run: pnpm --filter @openjob/dashboard test:e2e
 * Requires: postgres + valkey up (docker compose up -d postgres valkey)
 */
export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:3001',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'pnpm --filter @openjob/server exec tsx src/server.ts',
      port: 4010,
      reuseExistingServer: true,
      timeout: 60_000,
      cwd: '../..',
      env: {
        PORT: '4010',
        NODE_ENV: 'development',
        // Hermetic E2E: explicit env overrides repo .env, so disable every
        // live connector — otherwise real firehose traffic buries seeded
        // rows past page 1 within seconds.
        BLUESKY_ENABLED: 'false',
        MASTODON_ENABLED: 'false',
        JOBBOARDS_ENABLED: 'false',
        RSS_ENABLED: 'false',
        ATS_ENABLED: 'false',
        FB_BROWSER_ENABLED: 'false',
      },
    },
    {
      command: 'pnpm exec next dev -p 3001',
      port: 3001,
      reuseExistingServer: true,
      timeout: 90_000,
      env: {
        NEXT_API_REWRITE_TARGET: 'http://127.0.0.1:4010',
        NEXT_TELEMETRY_DISABLED: '1',
      },
    },
  ],
});
