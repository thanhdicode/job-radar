import type { Logger } from '@job-radar/observability';
import type { EnrichmentProvider } from './enrichment-providers.js';
import { CostGuard } from './cost-guard.js';
import type { EnrichmentInput, EnrichmentResult } from './enrichment-schemas.js';
import { enrichmentResultSchema } from './enrichment-schemas.js';
import type { Pool } from 'pg';
import type { NotificationDispatcher } from '@job-radar/contracts';

/**
 * Enrichment service — orchestrates async AI enrichment.
 *
 * CRITICAL: This NEVER blocks the first alert. The hot path completes
 * before enrichment is triggered. Enrichment edits the existing Telegram
 * message after completion.
 */

export interface EnrichmentServiceDeps {
  pool: Pool;
  logger: Logger;
  provider: EnrichmentProvider;
  costGuard: CostGuard;
  notifier: NotificationDispatcher;
  workspaceId: string;
  enabled: boolean;
  minBand: 'HOT' | 'CRITICAL' | 'REVIEW';
}

export interface EnrichmentJobResult {
  opportunityId: string;
  success: boolean;
  result?: EnrichmentResult;
  error?: string;
  telegramEdited: boolean;
}

/**
 * Migration helper: creates the enrichment_results table if it doesn't exist.
 * This is safe because it's idempotent and uses CREATE TABLE IF NOT EXISTS.
 */
export async function ensureEnrichmentTable(pool: Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS enrichment_results (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      opportunity_id uuid NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
      observation_id uuid REFERENCES observations(id) ON DELETE SET NULL,
      provider_name text NOT NULL,
      result_json jsonb NOT NULL,
      tokens_used int,
      estimated_cost_usd numeric(10,6),
      processing_time_ms int,
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (opportunity_id, provider_name)
    );
    CREATE INDEX IF NOT EXISTS idx_enrichment_results_workspace
      ON enrichment_results (workspace_id, created_at DESC);
  `);
}

export class EnrichmentService {
  constructor(private readonly deps: EnrichmentServiceDeps) {}

  /**
   * Check if an opportunity should be enriched based on its band.
   */
  shouldEnrich(band: string): boolean {
    if (!this.deps.enabled) return false;
    const bands = ['CRITICAL', 'HOT', 'REVIEW', 'STORE_ONLY'];
    const minIdx = bands.indexOf(this.deps.minBand);
    const oppIdx = bands.indexOf(band);
    return oppIdx >= 0 && oppIdx <= minIdx;
  }

  /**
   * Enrich an opportunity asynchronously.
   * This is called AFTER the hot path has completed (alert sent).
   */
  async enrich(input: EnrichmentInput): Promise<EnrichmentJobResult> {
    if (!this.deps.enabled) {
      return { opportunityId: input.opportunityId, success: false, error: 'Enrichment disabled', telegramEdited: false };
    }

    if (!this.deps.costGuard.canEnrich()) {
      const state = this.deps.costGuard.getState();
      this.deps.logger.warn(
        { opportunityId: input.opportunityId, reason: state.capReason },
        'enrichment skipped: cost cap exceeded',
      );
      return {
        opportunityId: input.opportunityId,
        success: false,
        error: state.capReason ?? 'COST_CAP_EXCEEDED',
        telegramEdited: false,
      };
    }

    const startTime = Date.now();
    try {
      const rawResult = await this.deps.provider.enrich(input);

      // Validate output through Zod schema
      const validated = enrichmentResultSchema.safeParse(rawResult);
      if (!validated.success) {
        this.deps.logger.error(
          { opportunityId: input.opportunityId, errors: validated.error.issues },
          'enrichment output failed schema validation',
        );
        await this.recordFailure(input, 'SCHEMA_VALIDATION_FAILED', validated.error.message);
        return {
          opportunityId: input.opportunityId,
          success: false,
          error: 'SCHEMA_VALIDATION_FAILED',
          telegramEdited: false,
        };
      }

      const result = validated.data;
      const processingTimeMs = Date.now() - startTime;

      // Record usage
      this.deps.costGuard.recordUsage(result.tokensUsed ?? 0, result.estimatedCostUsd ?? 0);

      // Store result in database
      await this.storeResult(input, result, processingTimeMs);

      // Try to edit the existing Telegram message
      let telegramEdited = false;
      try {
        telegramEdited = await this.editTelegramMessage(input.opportunityId, result);
      } catch (err) {
        this.deps.logger.warn(
          { err: err instanceof Error ? err.message : String(err), opportunityId: input.opportunityId },
          'failed to edit Telegram message after enrichment',
        );
      }

      this.deps.logger.info(
        { opportunityId: input.opportunityId, processingTimeMs, telegramEdited },
        'enrichment completed',
      );

      return { opportunityId: input.opportunityId, success: true, result, telegramEdited };
    } catch (err) {
      const errorType = err instanceof Error && err.name === 'AbortError' ? 'TIMEOUT' : 'PROVIDER_ERROR';
      const errorMsg = err instanceof Error ? err.message : String(err);
      this.deps.logger.error(
        { err: errorMsg, opportunityId: input.opportunityId, errorType },
        'enrichment failed',
      );
      await this.recordFailure(input, errorType, errorMsg);
      return {
        opportunityId: input.opportunityId,
        success: false,
        error: errorType,
        telegramEdited: false,
      };
    }
  }

  private async storeResult(
    input: EnrichmentInput,
    result: EnrichmentResult,
    processingTimeMs: number,
  ): Promise<void> {
    await this.deps.pool.query(
      `INSERT INTO enrichment_results
        (workspace_id, opportunity_id, observation_id, provider_name, result_json,
         tokens_used, estimated_cost_usd, processing_time_ms)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (opportunity_id, provider_name) DO UPDATE
       SET result_json = EXCLUDED.result_json,
           tokens_used = EXCLUDED.tokens_used,
           estimated_cost_usd = EXCLUDED.estimated_cost_usd,
           processing_time_ms = EXCLUDED.processing_time_ms,
           created_at = now()`,
      [
        this.deps.workspaceId,
        input.opportunityId,
        input.observationId,
        this.deps.provider.name,
        JSON.stringify(result),
        result.tokensUsed ?? null,
        result.estimatedCostUsd ?? null,
        processingTimeMs,
      ],
    );
  }

  private async recordFailure(input: EnrichmentInput, errorType: string, errorMsg: string): Promise<void> {
    await this.deps.pool.query(
      `INSERT INTO enrichment_results
        (workspace_id, opportunity_id, observation_id, provider_name, result_json, processing_time_ms)
       VALUES ($1, $2, $3, $4, $5, 0)
       ON CONFLICT (opportunity_id, provider_name) DO UPDATE
       SET result_json = EXCLUDED.result_json, created_at = now()`,
      [
        this.deps.workspaceId,
        input.opportunityId,
        input.observationId,
        this.deps.provider.name,
        JSON.stringify({ error: errorMsg, errorType, timestamp: new Date().toISOString() }),
      ],
    );
  }

  /**
   * Edit the existing Telegram alert message to append enrichment results.
   * If editing fails, the enrichment is still stored — the alert is not lost.
   */
  private async editTelegramMessage(opportunityId: string, result: EnrichmentResult): Promise<boolean> {
    // Find the notification for this opportunity
    const notifRes = await this.deps.pool.query(
      `SELECT n.id, n.external_chat_id, n.external_message_id
       FROM notifications n
       WHERE n.opportunity_id = $1 AND n.status = 'SENT' AND n.external_message_id IS NOT NULL
       ORDER BY n.created_at DESC LIMIT 1`,
      [opportunityId],
    );
    if (notifRes.rows.length === 0) return false;

    const notif = notifRes.rows[0] as {
      id: string;
      external_chat_id: string | null;
      external_message_id: string | null;
    };
    const chatId = notif.external_chat_id;
    const messageId = notif.external_message_id;
    if (!chatId || !messageId) return false;

    // Build enrichment text to append
    const lines: string[] = ['\n\n--- AI Analysis ---'];
    if (result.leadSummary) lines.push(`Summary: ${result.leadSummary}`);
    if (result.projectType) lines.push(`Project: ${result.projectType}`);
    if (result.budget?.text) lines.push(`Budget: ${result.budget.text}`);
    if (result.urgency !== 'unknown') lines.push(`Urgency: ${result.urgency}`);
    if (result.servicesNeeded.length > 0) lines.push(`Services: ${result.servicesNeeded.join(', ')}`);
    if (result.technologies.length > 0) lines.push(`Tech: ${result.technologies.join(', ')}`);
    if (result.projectComplexity !== 'unknown') lines.push(`Complexity: ${result.projectComplexity}`);
    if (result.suggestedReply) {
      lines.push(`\nSuggested reply:\n${result.suggestedReply}`);
    }

    // Use the notifier to edit the message (if supported)
    const editFn = (this.deps.notifier as unknown as {
      editMessageText?: (chatId: string, messageId: string, text: string) => Promise<boolean>;
    }).editMessageText;
    if (typeof editFn !== 'function') return false;

    return editFn(chatId, messageId, lines.join('\n'));
  }

  /**
   * Get enrichment status for the dashboard.
   */
  getCostGuardState() {
    return this.deps.costGuard.getState();
  }
}
