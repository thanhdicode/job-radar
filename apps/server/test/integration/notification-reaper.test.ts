import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import pg from 'pg';
import { OpportunityRepository, runMigrations } from '@job-radar/database';

const { Pool } = pg;
const DEFAULT_WORKSPACE_ID = '00000000-0000-0000-0000-000000000001';
const DATABASE_URL = process.env.DATABASE_URL ?? 'postgresql://jobradar:jobradar_dev@localhost:5432/jobradar';

let pool: pg.Pool;

beforeAll(async () => {
  await runMigrations(DATABASE_URL);
  pool = new Pool({ connectionString: DATABASE_URL, application_name: 'job-radar-test' });
});

afterAll(async () => {
  if (pool) await pool.end();
});

describe('SENDING reaper', () => {
  it('closes out stale SENDING rows and leaves fresh ones untouched', async () => {
    const oppRes = await pool.query(
      `INSERT INTO opportunities (workspace_id, status, current_fast_score, current_band,
            canonical_text, fingerprint_near)
       VALUES ($1, 'ALERTED', 90, 'CRITICAL', 'reaper fixture job', 'fp-reaper-001')
       RETURNING id`,
      [DEFAULT_WORKSPACE_ID],
    );
    const opportunityId = oppRes.rows[0]!.id as string;

    const staleRes = await pool.query(
      `INSERT INTO notifications (opportunity_id, channel, generation, status, telegram_request_started_at)
       VALUES ($1, 'telegram', 1, 'SENDING', now() - interval '10 minutes')
       RETURNING id`,
      [opportunityId],
    );
    const freshRes = await pool.query(
      `INSERT INTO notifications (opportunity_id, channel, generation, status, telegram_request_started_at)
       VALUES ($1, 'telegram', 2, 'SENDING', now())
       RETURNING id`,
      [opportunityId],
    );

    const repo = new OpportunityRepository(pool);
    const reaped = await repo.reapStuckSendingNotifications(300);
    expect(reaped).toBeGreaterThanOrEqual(1);

    const staleStatus = await pool.query('SELECT status FROM notifications WHERE id = $1', [
      staleRes.rows[0]!.id,
    ]);
    expect(staleStatus.rows[0]!.status).toBe('FAILED');

    const freshStatus = await pool.query('SELECT status FROM notifications WHERE id = $1', [
      freshRes.rows[0]!.id,
    ]);
    expect(freshStatus.rows[0]!.status).toBe('SENDING');
  });
});
