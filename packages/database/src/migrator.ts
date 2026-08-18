import pg from 'pg';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const { Pool } = pg;

const MIGRATIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');

interface MigrationFile {
  filename: string;
  path: string;
}

function listMigrations(): MigrationFile[] {
  const files = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql'));
  files.sort();
  return files.map((filename) => ({ filename, path: join(MIGRATIONS_DIR, filename) }));
}

async function ensureMigrationsTable(client: pg.PoolClient): Promise<void> {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id serial PRIMARY KEY,
      filename text NOT NULL UNIQUE,
      checksum text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    );
  `);
}

function sha256Hex(content: string): string {
  return createHash('sha256').update(content).digest('hex');
}

export interface MigrationResult {
  applied: string[];
  alreadyApplied: string[];
}

export async function runMigrations(connectionString: string): Promise<MigrationResult> {
  const pool = new Pool({ connectionString, application_name: 'job-radar-migrate' });
  try {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // Serialize concurrent migration runs so parallel integration tests do not
      // race inserting the same migration row.
      await client.query('SELECT pg_advisory_xact_lock(42)');
      await ensureMigrationsTable(client);
      const { rows: existing } = await client.query(
        'SELECT filename, checksum FROM schema_migrations ORDER BY filename',
      );
      const appliedChecksums = new Map(
        existing.map((r) => [r.filename as string, r.checksum as string]),
      );
      const migrations = listMigrations();
      const applied: string[] = [];
      for (const migration of migrations) {
        const sql = readFileSync(migration.path, 'utf-8');
        const checksum = sha256Hex(sql);
        const appliedChecksum = appliedChecksums.get(migration.filename);
        if (appliedChecksum) {
          if (appliedChecksum !== checksum) {
            throw new Error(
              `migration checksum mismatch for ${migration.filename}; create a new migration instead of editing an applied file`,
            );
          }
          continue;
        }
        await client.query(sql);
        await client.query(
          'INSERT INTO schema_migrations (filename, checksum) VALUES ($1, $2)',
          [migration.filename, checksum],
        );
        applied.push(migration.filename);
      }
      await client.query('COMMIT');
      return {
        applied,
        alreadyApplied: migrations
          .filter((m) => appliedChecksums.has(m.filename))
          .map((m) => m.filename),
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

export async function migrationStatus(connectionString: string): Promise<{
  applied: string[];
  pending: string[];
}> {
  const pool = new Pool({ connectionString, application_name: 'job-radar-migrate' });
  try {
    const client = await pool.connect();
    try {
      await ensureMigrationsTable(client);
      const { rows } = await client.query(
        'SELECT filename FROM schema_migrations ORDER BY filename',
      );
      const appliedSet = new Set(rows.map((r) => r.filename as string));
      const migrations = listMigrations();
      return {
        applied: migrations.filter((m) => appliedSet.has(m.filename)).map((m) => m.filename),
        pending: migrations.filter((m) => !appliedSet.has(m.filename)).map((m) => m.filename),
      };
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}
