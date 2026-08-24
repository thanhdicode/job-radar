import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Warm the Next dev server's on-demand compile cache before tests run.
 * Without this, the first browser navigation can race route compilation:
 * chunks 404 mid-compile, hydration dies, and locators wait forever.
 */
export default async function globalSetup(): Promise<void> {
  const envPath = resolve(__dirname, '../../../.env');
  try {
    for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^([A-Z_]+)=(.*)$/);
      const key = m?.[1];
      if (key !== undefined && !(key in process.env)) process.env[key] = m?.[2] ?? '';
    }
  } catch {
    // .env optional here — only used to seed nothing, just warm pages.
  }
  const base = 'http://127.0.0.1:3001';
  const deadline = Date.now() + 120_000;
  for (const route of ['/', '/login']) {
    for (;;) {
      try {
        const res = await fetch(`${base}${route}`);
        if (res.ok) break;
      } catch {
        /* server not accepting yet */
      }
      if (Date.now() > deadline) {
        throw new Error(`globalSetup: ${route} never became ready on ${base}`);
      }
      await new Promise((r) => setTimeout(r, 1_000));
    }
  }
}
