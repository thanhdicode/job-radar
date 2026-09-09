import type pg from 'pg';
import { randomUUID } from 'node:crypto';
import type {
  NormalizedObservation,
  FastScoreResult,
  NotificationReceipt,
  FeedbackRecord,
  StatusEvent,
  OpportunityStatus,
} from '@openjob/contracts';

export interface IngestionParams {
  workspaceId: string;
  observation: NormalizedObservation;
  score: FastScoreResult;
  shouldNotify: boolean;
  /** Cross-source merge window in seconds (default 30 days). */
  dedupMergeWindowSeconds?: number;
}

export interface IngestionResult {
  observationId: string;
  opportunityId: string;
  isNewObservation: boolean;
  notificationCreated: boolean;
  notificationId: string | null;
  /** True when attached to an existing cross-source opportunity. */
  merged?: boolean;
}

export interface NotificationRow {
  id: string;
  opportunityId: string;
  status: string;
  externalChatId: string | null;
  externalMessageId: string | null;
}

export class OpportunityRepository {
  constructor(private readonly pool: pg.Pool) {}

  async processIngestion(params: IngestionParams): Promise<IngestionResult> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await this.doIngestion(client, params);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  private async doIngestion(
    client: pg.PoolClient,
    params: IngestionParams,
  ): Promise<IngestionResult> {
    const { workspaceId, observation, score, shouldNotify } = params;
    const dedupKey =
      typeof observation.metadata['dedupKey'] === 'string'
        ? (observation.metadata['dedupKey'] as string)
        : null;
    const mergeWindowSeconds = params.dedupMergeWindowSeconds ?? 30 * 24 * 3600;

    // Serialize ingests of the same canonical job: two concurrent connectors
    // can otherwise both miss the merge SELECT below and both INSERT,
    // violating idx_opportunities_dedup_key (23505) and dropping the event.
    // Transaction-scoped advisory lock → the second waiter sees the first's
    // committed row and takes the merge path instead.
    if (dedupKey !== null) {
      await client.query(`SELECT pg_advisory_xact_lock(hashtextextended($1::text || ':' || $2::text, 0))`, [
        workspaceId,
        dedupKey,
      ]);
    }

    // 0. Cross-source merge: same canonical job seen on another board recently?
    //    When found, the observation attaches to the EXISTING opportunity — no
    //    duplicate lead, no duplicate alert; source_refs records the extra board.
    if (dedupKey !== null) {
      const merged = await client.query(
        `SELECT id FROM opportunities
          WHERE workspace_id = $1 AND dedup_key = $2
            AND last_observed_at > now() - make_interval(secs => $3)
          ORDER BY first_detected_at
          LIMIT 1`,
        [workspaceId, dedupKey, mergeWindowSeconds],
      );
      const mergedOpportunityId: string | undefined = merged.rows[0]?.id;

      if (mergedOpportunityId !== undefined) {
        const obsInsert = await client.query(
          `INSERT INTO observations (
                opportunity_id, source_id, connector_type, source_event_id,
                source_published_at, connector_received_at,
                text_original, text_normalized, text_search,
                canonical_url, open_action_json, author_json, community_json,
                fingerprint_exact, fingerprint_near, raw_payload_redacted, raw_retention_until)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
           ON CONFLICT (source_id, source_event_id) DO UPDATE SET updated_at = now()
           RETURNING id, (xmax = 0) AS was_inserted`,
          [
            mergedOpportunityId,
            observation.sourceId,
            observation.connectorType,
            observation.sourceEventId,
            observation.sourcePublishedAt ?? null,
            observation.connectorReceivedAt,
            observation.textOriginal,
            observation.textNormalized,
            observation.textSearch,
            observation.metadata['canonicalUrl'] ?? null,
            JSON.stringify(observation.openAction),
            observation.author ? JSON.stringify(observation.author) : null,
            observation.community ? JSON.stringify(observation.community) : null,
            observation.fingerprintExact,
            observation.fingerprintNear,
            observation.metadata['rawPayloadRedacted'] ?? null,
            observation.metadata['rawRetentionUntil'] ?? null,
          ],
        );
        const wasInserted: boolean = obsInsert.rows[0]!.was_inserted;

        // Record the score for analytics even on merges.
        if (wasInserted) {
          await client.query(
            `INSERT INTO score_results (opportunity_id, observation_id, kind, scoring_version,
                  relevance_score, freshness_score, total_score, band, suppressed, detail_json)
             VALUES ($1, $2, 'FAST', $3, $4, $5, $6, $7, $8, $9)`,
            [
              mergedOpportunityId,
              obsInsert.rows[0]!.id,
              score.scoringVersion,
              score.relevanceScore,
              score.freshnessScore,
              score.total,
              score.band,
              score.suppressed,
              JSON.stringify({ categories: score.categories, suppressionReasons: score.suppressionReasons }),
            ],
          );

          // Append a source_ref when this board's URL is new for the job.
          const refUrl =
            typeof observation.metadata['canonicalUrl'] === 'string'
              ? (observation.metadata['canonicalUrl'] as string)
              : null;
          if (refUrl !== null) {
            await client.query(
              `UPDATE opportunities SET
                    source_refs = CASE WHEN NOT EXISTS (
                      SELECT 1 FROM jsonb_array_elements(source_refs) e WHERE e->>'u' = $2)
                    THEN source_refs || $3::jsonb ELSE source_refs END,
                    last_observed_at = now(), updated_at = now()
                WHERE id = $1`,
              [
                mergedOpportunityId,
                refUrl,
                JSON.stringify([
                  { c: observation.connectorType, u: refUrl, t: new Date().toISOString() },
                ]),
              ],
            );
          } else {
            await client.query(
              `UPDATE opportunities SET last_observed_at = now(), updated_at = now() WHERE id = $1`,
              [mergedOpportunityId],
            );
          }
        }

        return {
          observationId: obsInsert.rows[0]!.id,
          opportunityId: mergedOpportunityId,
          isNewObservation: false,
          notificationCreated: false,
          notificationId: null,
          merged: true,
        };
      }
    }

    // 1. Insert or find opportunity by fingerprint_near (exact-text hash for Phase 0).
    const oppResult = await client.query(
      `INSERT INTO opportunities (workspace_id, status, current_fast_score, current_band,
            canonical_text, fingerprint_near, first_published_at, first_detected_at, last_observed_at,
            dedup_key, source_refs)
       VALUES ($1, 'NEW', $2, $3, $4, $5, $6, $7, $7, $8::text,
         COALESCE($9::jsonb, '[]'::jsonb))
       ON CONFLICT (workspace_id, fingerprint_near)
       DO UPDATE SET last_observed_at = now(), updated_at = now()
       RETURNING id, (xmax = 0) AS was_inserted`,
      [
        workspaceId,
        score.total,
        score.band,
        observation.textNormalized,
        observation.fingerprintNear,
        observation.sourcePublishedAt ?? null,
        observation.connectorReceivedAt,
        dedupKey,
        buildInitialSourceRef(observation),
      ],
    );
    const opportunityId: string = oppResult.rows[0]!.id;
    const opportunityWasInserted: boolean = oppResult.rows[0]!.was_inserted;

    // 2. Insert observation with ON CONFLICT to deduplicate by (source_id, source_event_id).
    const obsResult = await client.query(
      `INSERT INTO observations (
            opportunity_id, source_id, connector_type, source_event_id,
            source_published_at, connector_received_at,
            text_original, text_normalized, text_search,
            canonical_url, open_action_json, author_json, community_json,
            fingerprint_exact, fingerprint_near, raw_payload_redacted, raw_retention_until)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
       ON CONFLICT (source_id, source_event_id)
       DO UPDATE SET updated_at = now()
       RETURNING id, opportunity_id, (xmax = 0) AS was_inserted`,
      [
        opportunityId,
        observation.sourceId,
        observation.connectorType,
        observation.sourceEventId,
        observation.sourcePublishedAt ?? null,
        observation.connectorReceivedAt,
        observation.textOriginal,
        observation.textNormalized,
        observation.textSearch,
        observation.metadata['canonicalUrl'] ?? null,
        JSON.stringify(observation.openAction),
        observation.author ? JSON.stringify(observation.author) : null,
        observation.community ? JSON.stringify(observation.community) : null,
        observation.fingerprintExact,
        observation.fingerprintNear,
        observation.metadata['rawPayloadRedacted'] ?? null,
        observation.metadata['rawRetentionUntil'] ?? null,
      ],
    );
    const observationId: string = obsResult.rows[0]!.id;
    const isNewObservation: boolean = obsResult.rows[0]!.was_inserted;
    const resolvedOpportunityId: string = obsResult.rows[0]!.opportunity_id;

    // A source event is the idempotency boundary. If a replay arrives with changed
    // text, the observation's existing opportunity remains canonical; discard only
    // the candidate opportunity created by this transaction before the conflict was
    // resolved. The candidate row is still locked by this transaction, so no other
    // ingestion can attach an observation to it before this cleanup.
    if (
      opportunityWasInserted &&
      !isNewObservation &&
      opportunityId !== resolvedOpportunityId
    ) {
      await client.query(
        `DELETE FROM opportunities
           WHERE id = $1
             AND NOT EXISTS (SELECT 1 FROM observations WHERE opportunity_id = $1)`,
        [opportunityId],
      );
    }

    // 3. For new observations: insert immutable score and update opportunity current score.
    if (isNewObservation) {
      await client.query(
        `INSERT INTO score_results (opportunity_id, observation_id, kind, scoring_version,
              relevance_score, freshness_score, total_score, band, suppressed, detail_json)
         VALUES ($1, $2, 'FAST', $3, $4, $5, $6, $7, $8, $9)`,
        [
          resolvedOpportunityId,
          observationId,
          score.scoringVersion,
          score.relevanceScore,
          score.freshnessScore,
          score.total,
          score.band,
          score.suppressed,
          JSON.stringify({
            categories: score.categories,
            suppressionReasons: score.suppressionReasons,
          }),
        ],
      );

      await client.query(
        `UPDATE opportunities
            SET current_fast_score = $2, current_band = $3,
                status = CASE WHEN status = 'NEW' AND $3 IN ('HOT','CRITICAL') THEN 'ALERTED' ELSE status END,
                alerted_at = CASE WHEN $3 IN ('HOT','CRITICAL') AND alerted_at IS NULL THEN now() ELSE alerted_at END,
                updated_at = now()
          WHERE id = $1`,
        [resolvedOpportunityId, score.total, score.band],
      );

      // 4. Insert notification intent only for HOT/CRITICAL and when allowed.
      if (shouldNotify && (score.band === 'HOT' || score.band === 'CRITICAL') && !score.suppressed) {
        const notificationId = randomUUID();
        const notifResult = await client.query(
          `INSERT INTO notifications (id, opportunity_id, channel, generation, status)
           VALUES ($1, $2, 'telegram', 1, 'PENDING')
           ON CONFLICT (opportunity_id, channel, generation) DO NOTHING
           RETURNING id`,
          [notificationId, resolvedOpportunityId],
        );
        if (notifResult.rows.length > 0) {
          return {
            observationId,
            opportunityId: resolvedOpportunityId,
            isNewObservation: true,
            notificationCreated: true,
            notificationId: notifResult.rows[0]!.id as string,
          };
        }
      }
    }

    return {
      observationId,
      opportunityId: resolvedOpportunityId,
      isNewObservation,
      notificationCreated: false,
      notificationId: null,
    };
  }

  async updateNotificationResult(
    notificationId: string,
    receipt: NotificationReceipt,
  ): Promise<void> {
    await this.pool.query(
      `UPDATE notifications
          SET status = $2,
              external_chat_id = COALESCE($3, external_chat_id),
              external_message_id = COALESCE($4, external_message_id),
              last_error_code = $5,
              last_error_message = $6,
              telegram_request_started_at = COALESCE($7, telegram_request_started_at),
              telegram_accepted_at = COALESCE($8, telegram_accepted_at),
              attempt_count = attempt_count + 1,
              updated_at = now()
        WHERE id = $1`,
      [
        notificationId,
        receipt.status,
        receipt.externalChatId ?? null,
        receipt.externalMessageId ?? null,
        receipt.errorCode ?? null,
        receipt.errorMessage ?? null,
        receipt.telegramRequestStartedAt ?? null,
        receipt.telegramAcceptedAt ?? null,
      ],
    );
  }

  async markNotificationSending(notificationId: string): Promise<void> {
    await this.pool.query(
      `UPDATE notifications SET status = 'SENDING', telegram_request_started_at = now(), updated_at = now()
       WHERE id = $1`,
      [notificationId],
    );
  }

  /**
   * Close out notifications stranded in SENDING (e.g. the result write failed
   * after a successful/failed dispatch). Called periodically by the server;
   * there is no external queue worker in the single-VM deployment.
   */
  async reapStuckSendingNotifications(olderThanSeconds: number): Promise<number> {
    const res = await this.pool.query(
      `UPDATE notifications
          SET status = 'FAILED',
              last_error_code = 'SEND_TIMEOUT',
              last_error_message = 'stranded in SENDING past reaper threshold',
              updated_at = now()
        WHERE status = 'SENDING'
          AND telegram_request_started_at < now() - make_interval(secs => $1)
        RETURNING id`,
      [olderThanSeconds],
    );
    return res.rowCount ?? 0;
  }

  async getNotification(notificationId: string): Promise<NotificationRow | null> {
    const { rows } = await this.pool.query(
      `SELECT id, opportunity_id, status, external_chat_id, external_message_id FROM notifications WHERE id = $1`,
      [notificationId],
    );
    if (rows.length === 0) return null;
    const r = rows[0]!;
    return {
      id: r.id,
      opportunityId: r.opportunity_id,
      status: r.status,
      externalChatId: r.external_chat_id,
      externalMessageId: r.external_message_id,
    };
  }

  async markViewed(opportunityId: string): Promise<boolean> {
    const res = await this.pool.query(
      `UPDATE opportunities
          SET viewed_at = COALESCE(viewed_at, now()), updated_at = now()
        WHERE id = $1
        RETURNING viewed_at`,
      [opportunityId],
    );
    return (res.rowCount ?? 0) > 0;
  }

  async countObservations(sourceId: string, sourceEventId: string): Promise<number> {
    const { rows } = await this.pool.query(
      `SELECT count(*)::int AS c FROM observations WHERE source_id = $1 AND source_event_id = $2`,
      [sourceId, sourceEventId],
    );
    return rows[0]!.c as number;
  }

  async countNotifications(opportunityId: string): Promise<number> {
    const { rows } = await this.pool.query(
      `SELECT count(*)::int AS c FROM notifications WHERE opportunity_id = $1`,
      [opportunityId],
    );
    return rows[0]!.c as number;
  }

  async countScoreResults(opportunityId: string): Promise<number> {
    const { rows } = await this.pool.query(
      `SELECT count(*)::int AS c FROM score_results WHERE opportunity_id = $1`,
      [opportunityId],
    );
    return rows[0]!.c as number;
  }

  async addFeedback(record: FeedbackRecord): Promise<void> {
    await this.pool.query(
      `INSERT INTO feedback (opportunity_id, user_id, kind, note) VALUES ($1, $2, $3, $4)`,
      [record.opportunityId, record.userId ?? null, record.kind, record.note ?? null],
    );
  }

  async addStatusEvent(event: StatusEvent): Promise<void> {
    await this.pool.query(
      `INSERT INTO opportunity_status_events (opportunity_id, from_status, to_status, actor, source, occurred_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        event.opportunityId,
        event.fromStatus,
        event.toStatus,
        event.actor,
        event.source,
        event.occurredAt,
      ],
    );
    await this.pool.query(
      `UPDATE opportunities SET status = $2, updated_at = now() WHERE id = $1`,
      [event.opportunityId, event.toStatus],
    );
  }

  async getOpportunityStatus(opportunityId: string): Promise<OpportunityStatus | null> {
    const { rows } = await this.pool.query(
      `SELECT status FROM opportunities WHERE id = $1`,
      [opportunityId],
    );
    if (rows.length === 0) return null;
    return rows[0]!.status as OpportunityStatus;
  }
}

/**
 * Initial source_refs entry for a brand-new opportunity.
 * Shape: [{ c: connectorType, u: canonicalUrl, t: ISO timestamp }]
 */
function buildInitialSourceRef(observation: NormalizedObservation): string | null {
  const url =
    typeof observation.metadata['canonicalUrl'] === 'string'
      ? (observation.metadata['canonicalUrl'] as string)
      : observation.openAction.kind === 'url'
        ? observation.openAction.url
        : null;
  if (url === null) return null;
  return JSON.stringify([
    { c: observation.connectorType, u: url, t: new Date().toISOString() },
  ]);
}
