import pg from 'pg';

const { Pool } = pg;

export interface PoolOptions {
  connectionString: string;
  min: number;
  max: number;
}

export function createPool(opts: PoolOptions): pg.Pool {
  return new Pool({
    connectionString: opts.connectionString,
    min: opts.min,
    max: opts.max,
    application_name: 'job-radar',
  });
}

export type { Pool, PoolClient, QueryResult } from 'pg';
