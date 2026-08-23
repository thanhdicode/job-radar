import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Client } from 'pg';

/**
 * Minimal repo-.env reader (quote-safe: only used for DATABASE_URL).
 * Returns a connected pg Client bound to the workspace used by the app.
 */

export function readRepoDatabaseUrl(): string {
  // playwright always executes with apps/dashboard as cwd
  const envPath = resolve(process.cwd(), '../../.env');
  const text = readFileSync(envPath, 'utf8');
  const line = text.split(/\r?\n/).find((l) => l.startsWith('DATABASE_URL='));
  if (!line) throw new Error('DATABASE_URL not found in repo .env');
  return line.slice('DATABASE_URL='.length).trim();
}

const WORKSPACE_ID = '00000000-0000-0000-0000-000000000001';

export interface SeededLead {
  id: string;
  title: string;
  band: string;
}

/** Insert one opportunity directly (bypasses scoring) for UI assertions. */
export async function seedLead(opts: {
  title: string;
  band: 'CRITICAL' | 'HOT' | 'REVIEW' | 'STORE_ONLY';
  canonicalUrl?: string;
  score?: number;
}): Promise<SeededLead> {
  const client = new Client({ connectionString: readRepoDatabaseUrl() });
  await client.connect();
  try {
    const fingerprint = `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const res = await client.query(
      `INSERT INTO opportunities (workspace_id, status, current_fast_score, current_band,
            title, canonical_text, fingerprint_near, first_published_at)
       VALUES ($1, 'NEW', $2, $3, $4, $5, $6, now())
       RETURNING id`,
      [
        WORKSPACE_ID,
        opts.score ?? 80,
        opts.band,
        opts.title,
        `${opts.title} — seeded e2e lead for UI verification`,
        fingerprint,
      ],
    );
    const id = res.rows[0]!.id as string;

    // Attach an observation so canonical_url + sources render in the table.
    const sourceRes = await client.query(
      `SELECT id FROM sources WHERE workspace_id = $1 AND connector_type = 'jobboard' LIMIT 1`,
      [WORKSPACE_ID],
    );
    const sourceId = sourceRes.rows[0]?.id;
    if (sourceId && opts.canonicalUrl) {
      await client.query(
        `INSERT INTO observations (opportunity_id, source_id, connector_type, source_event_id,
              connector_received_at, text_original, text_normalized, text_search,
              canonical_url, fingerprint_exact, fingerprint_near)
         VALUES ($1, $2, 'jobboard', $3, now(), $4, $4, $4, $5, $6, $7)`,
        [
          id,
          sourceId,
          `e2e-obs-${fingerprint}`,
          `${opts.title} — seeded e2e lead for UI verification`,
          opts.canonicalUrl,
          `sha-${fingerprint}`,
          fingerprint,
        ],
      );
    }
    return { id, title: opts.title, band: opts.band };
  } finally {
    await client.end();
  }
}

/** Remove all leads created by the e2e suite. */
export async function cleanupSeeded(): Promise<void> {
  const client = new Client({ connectionString: readRepoDatabaseUrl() });
  await client.connect();
  try {
    await client.query(
      `DELETE FROM opportunities WHERE workspace_id = $1 AND fingerprint_near LIKE 'e2e-%'`,
      [WORKSPACE_ID],
    );
  } finally {
    await client.end();
  }
}
