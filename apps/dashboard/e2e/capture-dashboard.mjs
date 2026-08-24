// Captures docs/assets/dashboard.png: real login + leads feed with seeded rows.
// Run with servers up: Next :3001 (NEXT_API_REWRITE_TARGET=:4010), Fastify :4010.
import { chromium } from '@playwright/test';
import pg from 'pg';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const env = {};
for (const line of readFileSync(resolve('../../.env'), 'utf8').split(/\r?\n/)) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m) env[m[1]] = m[2];
}

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? 'postgresql://openjob:openjob_dev@127.0.0.1:55432/openjob' });
async function seed(title, band, score, url) {
  await pool.query(
    `INSERT INTO opportunities (workspace_id, status, current_fast_score, current_band,
          canonical_text, fingerprint_near, source_refs)
     VALUES ('00000000-0000-0000-0000-000000000001', $2, $3, $4, $1, $5,
       CASE WHEN $6::text IS NULL THEN '[]'::jsonb
            ELSE jsonb_build_array(jsonb_build_object('u', $6::text)) END)
     ON CONFLICT (workspace_id, fingerprint_near) DO NOTHING`,
    [title, band === 'CRITICAL' || band === 'HOT' ? 'ALERTED' : 'NEW', score, band, `shot-${score}`, url ?? null],
  );
}
await pool.query("DELETE FROM opportunities WHERE fingerprint_near LIKE 'shot-%'");
await seed('Build landing page cho shop mỹ phẩm — budget 8tr, cần gấp', 'CRITICAL', 95, 'https://t.me/openjob_demo/1');
await seed('Senior React Developer (Remote) — Greenhouse', 'HOT', 85, 'https://boards.greenhouse.io/demo/42');
await seed('Cần người fix website WordPress load chậm', 'HOT', 78, null);
await seed('Thiết kế lại UI dashboard SaaS (Figma + React)', 'REVIEW', 62, 'https://remoteok.com/demo');
await pool.end();

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://127.0.0.1:3001/login');
await page.locator('input[type=email]').fill(env.ADMIN_EMAIL);
await page.locator('input[type=password]').fill(env.ADMIN_PASSWORD_BOOTSTRAP);
await page.locator('button[type=submit]').click();
await page.waitForURL(/overview/, { timeout: 60_000 });
await page.goto('http://127.0.0.1:3001/leads');
await page.waitForLoadState('networkidle');
await page.waitForTimeout(1500);
await page.screenshot({ path: resolve('../../docs/assets/dashboard.png') });
await browser.close();
console.log('saved docs/assets/dashboard.png');
