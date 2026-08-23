import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Locate and load the nearest `.env` walking up from startDir (max 5 levels).
 *
 * Why: binaries (server, migrate) must work regardless of cwd, and shell
 * `source .env` corrupts values containing double quotes (bash quote removal),
 * which silently breaks JSON-typed env vars (RSS_FEEDS_JSON etc).
 *
 * Uses Node's built-in process.loadEnvFile() — existing process.env entries
 * keep precedence over file values.
 */
export function loadLocalEnv(startDir: string = process.cwd()): boolean {
  let dir = resolve(startDir);
  for (let depth = 0; depth < 5; depth++) {
    const candidate = resolve(dir, '.env');
    if (existsSync(candidate)) {
      try {
        process.loadEnvFile(candidate);
        return true;
      } catch {
        // Malformed .env must not crash binaries that have full env via real
        // environment (production containers). Startup validation still guards
        // required vars.
        return false;
      }
    }
    const parent = resolve(dir, '..');
    if (parent === dir) break;
    dir = parent;
  }
  return false;
}
