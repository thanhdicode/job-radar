import type pg from 'pg';

/**
 * Minimal cursor provider shared between a streaming client and its connector.
 */
export interface CursorProvider {
  get(): number | null;
  set(cursorUs: number): void;
}

export class MutableCursorProvider implements CursorProvider {
  cursorUs: number | null = null;

  get(): number | null {
    return this.cursorUs;
  }

  set(cursorUs: number): void {
    this.cursorUs = cursorUs;
  }
}

/**
 * A generic streaming checkpoint store backed by `connector_checkpoints`.
 *
 * Unlike the Threads scheduler, which keeps per-query watermarks, streaming
 * connectors usually need a single cursor per source. This store persists
 * arbitrary JSON state keyed by `source_id`.
 */
export interface StreamingCheckpoint {
  cursor?: string | null;
  [key: string]: unknown;
}

export interface StreamingCheckpointStore {
  load(): Promise<StreamingCheckpoint>;
  save(state: StreamingCheckpoint): Promise<void>;
}

/** Postgres-backed checkpoint store for production. */
export class PostgresStreamingCheckpointStore implements StreamingCheckpointStore {
  private readonly pool: pg.Pool;
  private readonly sourceId: string;
  private cache: StreamingCheckpoint = {};

  constructor(pool: pg.Pool, sourceId: string) {
    this.pool = pool;
    this.sourceId = sourceId;
  }

  async load(): Promise<StreamingCheckpoint> {
    const { rows } = await this.pool.query(
      `SELECT state_json, high_water_timestamp, cursor
         FROM connector_checkpoints
        WHERE source_id = $1`,
      [this.sourceId],
    );
    if (rows.length === 0) {
      this.cache = {};
      return this.cache;
    }
    const raw = rows[0]!.state_json as Record<string, unknown> | null | undefined;
    this.cache = isCheckpoint(raw) ? raw : {};
    if (typeof rows[0]!.cursor === 'string' && !this.cache.cursor) {
      this.cache.cursor = rows[0]!.cursor;
    }
    return this.cache;
  }

  async save(state: StreamingCheckpoint): Promise<void> {
    this.cache = { ...state };
    const cursor = (typeof state.cursor === 'string' ? state.cursor : null) ?? null;
    const highWater = (state.highWaterTimestamp instanceof Date ? state.highWaterTimestamp : null) ?? null;
    await this.pool.query(
      `INSERT INTO connector_checkpoints (source_id, checkpoint_version, cursor, high_water_timestamp, state_json, updated_at)
       VALUES ($1, 1, $2, $3, $4, now())
       ON CONFLICT (source_id)
       DO UPDATE SET
         cursor = EXCLUDED.cursor,
         high_water_timestamp = GREATEST(connector_checkpoints.high_water_timestamp, EXCLUDED.high_water_timestamp),
         state_json = EXCLUDED.state_json,
         updated_at = now()`,
      [this.sourceId, cursor, highWater, JSON.stringify(this.cache)],
    );
  }
}

/** In-memory checkpoint store for unit tests that do not touch Postgres. */
export class InMemoryStreamingCheckpointStore implements StreamingCheckpointStore {
  private state: StreamingCheckpoint = {};

  async load(): Promise<StreamingCheckpoint> {
    return this.state;
  }

  async save(state: StreamingCheckpoint): Promise<void> {
    this.state = { ...state };
  }
}

function isCheckpoint(value: unknown): value is StreamingCheckpoint {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
