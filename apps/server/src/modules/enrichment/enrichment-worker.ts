import { Queue, Worker, type JobsOptions } from 'bullmq';
import { Redis } from 'ioredis';
import type { Pool } from 'pg';
import type { Logger } from '@job-radar/observability';
import type { EnrichmentInput } from './enrichment-schemas.js';
import type { EnrichmentService } from './enrichment-service.js';

export const ENRICHMENT_QUEUE_NAME = 'enrichment';

/**
 * Async enrichment runner. The hot path NEVER enqueues here — a 30s scheduler
 * picks up recently-alerted opportunities and hands them to a BullMQ worker
 * (Valkey-backed), so an LLM outage or Valkey downtime cannot affect alerts.
 */

export interface EnrichmentWorkerDeps {
  valkeyUrl: string;
  pool: Pool;
  service: EnrichmentService;
  logger: Logger;
  workspaceId: string;
  minBand: 'HOT' | 'CRITICAL' | 'REVIEW';
}

const BANDS_AT_OR_ABOVE: Record<'HOT' | 'CRITICAL' | 'REVIEW', string[]> = {
  CRITICAL: ['CRITICAL'],
  HOT: ['CRITICAL', 'HOT'],
  REVIEW: ['CRITICAL', 'HOT', 'REVIEW'],
};

export interface EnrichmentCandidate extends EnrichmentInput {}

export async function pickEnrichmentCandidates(
  pool: Pool,
  workspaceId: string,
  minBand: 'HOT' | 'CRITICAL' | 'REVIEW',
  limit = 50,
): Promise<EnrichmentCandidate[]> {
  const bands = BANDS_AT_OR_ABOVE[minBand];
  const res = await pool.query(
    `SELECT o.id AS opportunity_id,
            ob.id AS observation_id,
            ob.text_original,
            ob.connector_type,
            ob.community_json ->> 'name' AS community_name
       FROM opportunities o
       JOIN LATERAL (
         SELECT id, text_original, connector_type, community_json
           FROM observations
          WHERE opportunity_id = o.id
          ORDER BY connector_received_at DESC
          LIMIT 1
       ) ob ON true
      WHERE o.workspace_id = $1
        AND o.alerted_at IS NOT NULL
        AND o.alerted_at > now() - interval '24 hours'
        AND o.current_band = ANY($2::text[])
        AND NOT EXISTS (
          SELECT 1 FROM enrichment_results er WHERE er.opportunity_id = o.id
        )
      ORDER BY o.current_band, o.alerted_at DESC
      LIMIT $3`,
    [workspaceId, bands, limit],
  );
  return res.rows
    .map((r) => ({
      opportunityId: r.opportunity_id as string,
      observationId: r.observation_id as string,
      text: String(r.text_original ?? '').slice(0, 8192),
      sourceConnectorType: String(r.connector_type ?? 'unknown'),
      ...(typeof r.community_name === 'string' ? { communityName: r.community_name } : {}),
    }))
    .filter((c) => c.text.length > 0);
}

export interface EnrichmentRuntime {
  enqueueDue(): Promise<number>;
  close(): Promise<void>;
}

export async function startEnrichmentRuntime(deps: EnrichmentWorkerDeps): Promise<EnrichmentRuntime> {
  // maxRetriesPerRequest: null is required by BullMQ (blocking connections).
  const connection = new Redis(deps.valkeyUrl, { maxRetriesPerRequest: null });
  const queue = new Queue(ENRICHMENT_QUEUE_NAME, { connection });
  const worker = new Worker<EnrichmentCandidate>(
    ENRICHMENT_QUEUE_NAME,
    async (job) => {
      await deps.service.enrich(job.data);
    },
    { connection, concurrency: 2 },
  );

  worker.on('failed', (job, err) => {
    deps.logger.warn(
      { jobId: job?.id ?? 'unknown', err: err.message },
      'enrichment job failed',
    );
  });

  const enqueueDue = async (): Promise<number> => {
    const candidates = await pickEnrichmentCandidates(
      deps.pool,
      deps.workspaceId,
      deps.minBand,
    );
    for (const candidate of candidates) {
      const opts: JobsOptions = {
        jobId: candidate.opportunityId,
        attempts: 3,
        backoff: { type: 'exponential', delay: 30_000 },
        removeOnComplete: { age: 3_600 },
        removeOnFail: { age: 24 * 3_600 },
      };
      await queue.add('enrich', candidate, opts);
    }
    if (candidates.length > 0) {
      deps.logger.info({ count: candidates.length }, 'enrichment jobs enqueued');
    }
    return candidates.length;
  };

  return {
    enqueueDue,
    close: async () => {
      await worker.close();
      await queue.close();
      await connection.quit();
    },
  };
}
