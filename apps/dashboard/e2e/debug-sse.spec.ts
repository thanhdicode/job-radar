import { test, expect } from '@playwright/test';
import { seedLead } from './helpers/db.js';

test('debug sse authenticated', async ({ page }) => {
  const logs: string[] = [];
  page.on('console', (msg) => logs.push(`[console.${msg.type()}] ${msg.text().slice(0, 120)}`));
  page.on('request', (req) => {
    if (req.url().includes('events/stream')) logs.push(`[req] ${req.method()} ${req.url()}`);
  });
  page.on('response', (res) => {
    if (res.url().includes('events/stream')) logs.push(`[res] ${res.status()} ${res.headers()['content-type'] ?? ''}`);
  });

  // Inline UI login (fresh session every run)
  await page.goto('/login');
  await page.locator('input[type=email]').fill(process.env.E2E_ADMIN_EMAIL ?? '');
  await page.locator('input[type=password]').fill(process.env.E2E_ADMIN_PASSWORD ?? '');
  await page.locator('button[type=submit]').click();
  await page.waitForURL(/overview/, { timeout: 30_000 });
  logs.push('[state] logged in');

  await page.goto('/leads');
  await expect(page.locator('tbody tr').first()).toBeVisible({ timeout: 30_000 });
  logs.push(`[state] leads visible, url=${page.url()}`);

  await seedLead({ title: 'DEBUG AUTH SSE LEAD QQQ', band: 'HOT', score: 90 });
  logs.push('[action] seeded');

  await page.waitForTimeout(15000);
  console.log('--- relevant logs ---');
  const rel = logs.filter((l) => l.includes('stream') || l.includes('[state]') || l.includes('[action]'));
  console.log(rel.join('\n') || '(none)');
  console.log('--- banner count:', await page.getByText(/lead mới vừa về/i).count());
  console.log('--- console errors:', logs.filter((l) => l.startsWith('[console.error]')).slice(0, 3).join(' | ') || '(none)');
});
