import { test, expect } from '@playwright/test';
import { cleanupSeeded, seedLead } from './helpers/db.js';

/**
 * JobRadar dashboard E2E — real stack (Fastify :4000 + Next :3001 + PostgreSQL).
 * Covers: auth, leads table render, no-reload filtering, debounced search,
 * OPEN deep link, and the live SSE new-lead banner.
 */

test.describe.configure({ mode: 'serial' });

const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? '';
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? '';

test.beforeAll(async () => {
  await cleanupSeeded();
  await seedLead({
    title: 'E2E Senior React Developer (Remote)',
    band: 'HOT',
    score: 85,
    canonicalUrl: 'https://boards.greenhouse.io/e2e/jobs/1',
  });
  await seedLead({ title: 'E2E Node Fix Urgent', band: 'REVIEW', score: 60 });
});

test.afterAll(async () => {
  await cleanupSeeded();
});

async function login(page: import('@playwright/test').Page): Promise<void> {
  await page.goto('/login');
  await page.locator('input[type=email]').fill(ADMIN_EMAIL);
  await page.locator('input[type=password]').fill(ADMIN_PASSWORD);
  await page.locator('button[type=submit]').click();
  await page.waitForURL(/overview/, { timeout: 30_000 });
}

test.describe('auth', () => {
  test('wrong credentials are rejected with an error', async ({ page }) => {
    await page.goto('/login');
    await page.locator('input[type=email]').fill(ADMIN_EMAIL);
    await page.locator('input[type=password]').fill('definitely-wrong-password');
    await page.locator('button[type=submit]').click();
    await expect(page.locator('text=/invalid email or password|login failed|unauthorized|sai/i').first()).toBeVisible({ timeout: 15_000 });
    await expect(page).toHaveURL(/login/);
  });

  test('correct credentials land on overview', async ({ page }) => {
    await login(page);
    await expect(page).toHaveURL(/overview/);
    // Persist the authenticated session for the rest of the suite.
    await page.context().storageState({ path: 'e2e/.auth/state.json' });
  });
});

test.describe('leads portal', () => {
  test.use({ storageState: 'e2e/.auth/state.json' });

  test('renders seeded lead rows with band badges', async ({ page }) => {
    await page.goto('/leads');
    const row = page.locator('tr', { hasText: 'E2E Senior React Developer (Remote)' });
    await expect(row).toBeVisible({ timeout: 30_000 });
    await expect(row.getByText('HOT', { exact: true })).toBeVisible();
  });

  test('band filter updates results WITHOUT full page reload', async ({ page }) => {
    await page.goto('/leads?band=HOT');
    await expect(page.getByText('E2E Senior React Developer (Remote)').first()).toBeVisible();
    // SPA marker: survives client-side refetch, would vanish on a hard reload.
    await page.evaluate(() => {
      (window as unknown as Record<string, unknown>).__e2eMarker = 42;
    });
    await page.locator('select').first().selectOption('CRITICAL');
    await page.waitForURL(/band=CRITICAL/);
    await expect(page.evaluate(() => (window as unknown as Record<string, unknown>).__e2eMarker)).resolves.toBe(42);
    // HOT-only lead disappears under CRITICAL filter.
    await expect(page.getByText('E2E Senior React Developer (Remote)')).toHaveCount(0);
  });

  test('search auto-applies after debounce without Enter', async ({ page }) => {
    await page.goto('/leads');
    const reqPromise = page.waitForRequest(
      (req) => req.url().includes('/api/leads') && req.url().includes('q=Node+Fix'),
      { timeout: 10_000 },
    );
    await page.getByPlaceholder(/search/i).fill('Node Fix');
    const req = await reqPromise;
    expect(new URL(req.url()).searchParams.get('q')).toBe('Node Fix');
    await expect(page.getByText('E2E Node Fix Urgent').first()).toBeVisible();
  });

  test('OPEN action is a deep link to the original post in a new tab', async ({ page }) => {
    await page.goto('/leads?band=HOT');
    const open = page.getByRole('link', { name: /^open$/i }).first();
    await expect(open).toBeVisible();
    await expect(open).toHaveAttribute('target', '_blank');
    await expect(open).toHaveAttribute('href', 'https://boards.greenhouse.io/e2e/jobs/1');
  });

  test('SSE pushes new-lead banner; clicking loads it in place', async ({ page }) => {
    await page.goto('/leads');
    await expect(page.getByText('E2E Senior React Developer (Remote)').first()).toBeVisible();

    const banner = page.getByText(/lead mới vừa về/i);
    await banner.waitFor({ state: 'hidden' }).catch(() => {}); // ensure clean start

    // New row lands while the page is open — server should push via SSE.
    await seedLead({
      title: 'E2E Live Banner Flutter Dev',
      band: 'CRITICAL',
      score: 95,
      canonicalUrl: 'https://remoteok.com/e2e-live',
    });

    await expect(banner).toBeVisible({ timeout: 25_000 });
    await banner.click();
    await expect(page.getByText('E2E Live Banner Flutter Dev')).toBeVisible({ timeout: 20_000 });
    await expect(banner).toBeHidden();
  });
});
