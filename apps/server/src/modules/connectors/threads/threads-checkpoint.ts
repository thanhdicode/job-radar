import type pg from 'pg';

/**
 * DB-backed per-query watermark/checkpoint store for the Threads connector.
 *
 * Persists the high-water published timestamp per query so that restarts do not
 * lose progress and re-polling with an overlap window only re-fetches recent
 * posts. The existing (source_id, source_event_id) DB idempotency absorbs any
 * duplicates produced by the overlap window.
 *
 * Storage uses the `connector_checkpoints` table (source_id PK) with per-query
 * state kept in `state_json` and the overall high-water in
 * `high_water_timestamp`.
 */

export interface QueryWatermark {
  queryId: string;
  highWaterUnixSeconds: number;
  lastRequestIso: string | null;
  lastSuccessIso: string | null;
}

export interface CheckpointState {
  queries: Record<string, QueryWatermark>;
}

export interface CheckpointStore {
  load(): Promise<CheckpointState>;
  getQuery(queryId: string): QueryWatermark | undefined;
  saveQuery(watermark: QueryWatermark): Promise<void>;
}

export class ThreadsCheckpointStore implements CheckpointStore {
  private state: CheckpointState = { queries: {} };
  private readonly sourceId: string;
  private readonly pool: pg.Pool;

  constructor(pool: pg.Pool, sourceId: string) {
    this.pool = pool;
    this.sourceId = sourceId;
  }

  async load(): Promise<CheckpointState> {
    const { rows } = await this.pool.query(
      `SELECT state_json, high_water_timestamp
         FROM connector_checkpoints
        WHERE source_id = $1`,
      [this.sourceId],
    );
    if (rows.length === 0) {
      this.state = { queries: {} };
      return this.state;
    }
    const raw = rows[0]!.state_json as unknown;
    const queries = isCheckpointState(raw) ? raw.queries : {};
    this.state = { queries: { ...queries } };
    return this.state;
  }

  getQuery(queryId: string): QueryWatermark | undefined {
    return this.state.queries[queryId];
  }

  async saveQuery(watermark: QueryWatermark): Promise<void> {
    this.state.queries[watermark.queryId] = watermark;
    const highWaterDate = new Date(watermark.highWaterUnixSeconds * 1000);
    await this.pool.query(
      `INSERT INTO connector_checkpoints (source_id, checkpoint_version, cursor, high_water_timestamp, state_json, updated_at)
       VALUES ($1, 1, $2, $3, $4, now())
       ON CONFLICT (source_id)
       DO UPDATE SET
         high_water_timestamp = GREATEST(connector_checkpoints.high_water_timestamp, EXCLUDED.high_water_timestamp),
         state_json = EXCLUDED.state_json,
         updated_at = now()`,
      [
        this.sourceId,
        watermark.queryId,
        highWaterDate.toISOString(),
        JSON.stringify(this.state),
      ],
    );
  }

  /** In-memory snapshot, primarily for health/tests. */
  snapshot(): CheckpointState {
    return { queries: { ...this.state.queries } };
  }
}

function isCheckpointState(value: unknown): value is CheckpointState {
  if (typeof value !== 'object' || value === null) return false;
  const queries = (value as { queries?: unknown }).queries;
  return typeof queries === 'object' && queries !== null;
}

/** In-memory checkpoint store for unit tests that do not touch Postgres. */
export class InMemoryCheckpointStore implements CheckpointStore {
  private state: CheckpointState = { queries: {} };

  async load(): Promise<CheckpointState> {
    return this.state;
  }

  getQuery(queryId: string): QueryWatermark | undefined {
    return this.state.queries[queryId];
  }

  async saveQuery(watermark: QueryWatermark): Promise<void> {
    this.state.queries[watermark.queryId] = watermark;
  }

  snapshot(): CheckpointState {
    return { queries: { ...this.state.queries } };
  }
}
