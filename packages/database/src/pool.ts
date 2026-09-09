import pg from 'pg';

const { Pool } = pg;

export interface PoolOptions {
  connectionString: string;
  min: number;
  max: number;
}

export function createPool(opts: PoolOptions): pg.Pool {
  const pool = new Pool({
    connectionString: opts.connectionString,
    min: opts.min,
    max: opts.max,
    application_name: 'openjob',
  });
  // pg emits pool-level errors for idle clients. Without a listener Node
  // treats the event as uncaught and kills the server during transient WARP/
  // Supabase IPv6 reconnects. Request-level failures still propagate.
  pool.on('error', (err) => {
    console.error('[database] idle client error:', err.message);
  });
  return pool;
}

export type { Pool, PoolClient, QueryResult } from 'pg';
