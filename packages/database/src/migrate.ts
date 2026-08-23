import { runMigrations } from './migrator.js';
import { loadLocalEnv } from '@job-radar/config';

loadLocalEnv();

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error('DATABASE_URL is required');
    process.exit(1);
  }
  try {
    const result = await runMigrations(connectionString);
    if (result.applied.length > 0) {
      for (const f of result.applied) console.log(`  applied: ${f}`);
    }
    console.log(`migrations complete: ${result.applied.length} applied, ${result.alreadyApplied.length} already applied`);
  } catch (err) {
    console.error('migration failed:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}

void main();
