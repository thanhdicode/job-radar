import { migrationStatus } from './migrator.js';
import { loadLocalEnv } from '@job-radar/config';

loadLocalEnv();

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error('DATABASE_URL is required');
    process.exit(1);
  }
  try {
    const status = await migrationStatus(connectionString);
    console.log(`applied (${status.applied.length}):`);
    for (const f of status.applied) console.log(`  ✓ ${f}`);
    console.log(`pending (${status.pending.length}):`);
    for (const f of status.pending) console.log(`  · ${f}`);
  } catch (err) {
    console.error('status check failed:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}

void main();
