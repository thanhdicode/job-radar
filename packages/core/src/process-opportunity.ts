import type {
  RawOpportunityEvent,
  NormalizedObservation,
  FastScoreResult,
  NotificationIntent,
  NotificationReceipt,
  NotificationDispatcher,
  Clock,
  ProcessResult,
  ProcessOutcome,
} from '@job-radar/contracts';
import { normalizeEvent } from './normalizer.js';
import { scoreObservation } from './scoring.js';
import { computeCanonicalDedupKey } from './dedup-key.js';
import type { DedupEngine } from './dedup.js';
import type { NearDedupEngine } from './near-dedup.js';

export interface HistogramPort {
  observe(value: number): void;
}
export interface CounterPort {
  labels(...labels: string[]): { inc(): void };
  inc(): void;
}
export interface HotPathMetricsPort {
  fastScoreDuration: HistogramPort;
  dbTransactionDuration: HistogramPort;
  telegramSendDuration: HistogramPort;
  internalAlertDuration: HistogramPort;
  eventsIngested: CounterPort;
  alertsSent: CounterPort;
  duplicateObservations: CounterPort;
  suppressedEvents: CounterPort;
}

export interface ProcessRepository {
  processIngestion(params: {
    workspaceId: string;
    observation: NormalizedObservation;
    score: FastScoreResult;
    shouldNotify: boolean;
    /** Cross-source merge window (seconds). */
    dedupMergeWindowSeconds?: number;
  }): Promise<{
    observationId: string;
    opportunityId: string;
    isNewObservation: boolean;
    notificationCreated: boolean;
    notificationId: string | null;
    /** True when attached to an existing cross-source opportunity. */
    merged?: boolean;
  }>;
  updateNotificationResult(notificationId: string, receipt: NotificationReceipt): Promise<void>;
  markNotificationSending(notificationId: string): Promise<void>;
}

export interface ProcessDeps {
  repo: ProcessRepository;
  dedup: DedupEngine;
  nearDedup?: NearDedupEngine;
  notifier: NotificationDispatcher;
  clock: Clock;
  metrics?: HotPathMetricsPort;
  workspaceId: string;
  alertMaxAgeSeconds?: number;
  /** Cross-source merge window in seconds (default 30 days). */
  dedupMergeWindowSeconds?: number;
  /**
   * Feedback-loop weight overrides, resolved per event. Returning undefined
   * uses the static CATEGORY_WEIGHTS table.
   */
  weightOverrides?: () => Record<string, number> | undefined;
}

function buildIntent(
  observation: NormalizedObservation,
  score: FastScoreResult,
  opportunityId: string,
  notificationId: string,
  createdAt: Date,
): NotificationIntent {
  const evidence = score.categories
    .filter((c) => c.matchedTerms.length > 0)
    .flatMap((c) => c.matchedTerms.slice(0, 3));
  return {
    notificationId,
    opportunityId,
    channel: 'telegram',
    generation: 1,
    band: score.band,
    score: score.total,
    sourceId: observation.sourceId,
    connectorType: observation.connectorType,
    textOriginal: observation.textOriginal,
    textNormalized: observation.textNormalized,
    openAction: observation.openAction,
    matchedEvidence: evidence,
    suppressionReasons: score.suppressionReasons,
    createdAt,
    ...(observation.sourcePublishedAt ? { sourcePublishedAt: observation.sourcePublishedAt } : {}),
    ...(typeof observation.metadata['title'] === 'string'
      ? { title: observation.metadata['title'] }
      : {}),
    ...(observation.author ? { author: observation.author } : {}),
    ...(observation.community ? { community: observation.community } : {}),
  };
}

export async function processOpportunity(
  raw: RawOpportunityEvent,
  deps: ProcessDeps,
): Promise<ProcessResult> {
  const { repo, dedup, nearDedup, notifier, clock, metrics, workspaceId, alertMaxAgeSeconds } = deps;
  const connectorReceivedAt = new Date(raw.connectorReceivedAt);

  // 1. Validate / normalize
  const observation = normalizeEvent(raw);
  const normalizedAt = clock.now();

  // 1b. Cross-source canonical key — same job on multiple boards collapses to one lead.
  const company =
    raw.author?.displayName ?? raw.author?.platformId ?? undefined;
  const titleOrText = raw.content.title ?? observation.textNormalized;
  const dedupKey = computeCanonicalDedupKey(company, titleOrText);
  if (dedupKey !== null) {
    observation.metadata['dedupKey'] = dedupKey;
    if (raw.author?.displayName || raw.author?.platformId) {
      observation.metadata['dedupCompany'] = company as string;
    }
  }

  // 2. Score (FastScore — deterministic, no LLM)
  const scoreStart = clock.hrtimeMs();
  const score = scoreObservation(observation, clock.now(), deps.weightOverrides?.());
  const fastScoredAt = clock.now();
  if (metrics) {
    metrics.fastScoreDuration.observe((clock.hrtimeMs() - scoreStart) / 1000);
  }

  // 3. Fingerprint / dedup (fingerprints already computed in normalizer; dedup engine validates)
  void dedup;
  const dedupedAt = clock.now();

  // 3b. Near-dedup check (Simhash). Only for events WITHOUT a canonical
  // dedup key: those rely on the DB cross-source merge to attach second-board
  // copies (source_refs); dropping them here would defeat the merge. Near-dedup
  // instead suppresses fuzzy reposts that lack company/title structure.
  if (nearDedup && dedupKey === null) {
    const isNearDup = nearDedup.addText(observation.textSearch);
    if (isNearDup) {
      if (metrics) {
        metrics.duplicateObservations.inc();
      }
      return {
        outcome: 'DUPLICATE_OBSERVATION',
        observation,
        opportunityId: '',
        score,
        timestamps: { connectorReceivedAt, normalizedAt, fastScoredAt, dedupedAt, persistedAt: clock.now() },
      };
    }
  }

  // 4. DB transaction: observation + score + optional notification intent
  const dbStart = clock.hrtimeMs();
  const shouldNotify = !score.suppressed;
  const ingestion = await repo.processIngestion({
    workspaceId,
    observation,
    score,
    shouldNotify,
    ...(deps.dedupMergeWindowSeconds !== undefined
      ? { dedupMergeWindowSeconds: deps.dedupMergeWindowSeconds }
      : {}),
  });
  const persistedAt = clock.now();
  if (metrics) {
    metrics.dbTransactionDuration.observe((clock.hrtimeMs() - dbStart) / 1000);
  }

  // Record counters
  if (metrics) {
    metrics.eventsIngested.labels(observation.connectorType, score.band).inc();
    if (!ingestion.isNewObservation) {
      metrics.duplicateObservations.inc();
    }
    if (score.suppressed) {
      metrics.suppressedEvents.inc();
    }
  }

  // 5. If no notification intent -> return early (no alert)
  if (!ingestion.notificationCreated || !ingestion.notificationId) {
    const outcome: ProcessOutcome = ingestion.isNewObservation
      ? score.suppressed
        ? 'SUPPRESSED'
        : 'CREATED_NO_ALERT'
      : 'DUPLICATE_OBSERVATION';
    return {
      outcome,
      observation,
      opportunityId: ingestion.opportunityId,
      score,
      timestamps: {
        connectorReceivedAt,
        normalizedAt,
        fastScoredAt,
        dedupedAt,
        persistedAt,
      },
    };
  }

  // 6. Telegram dispatch (after commit — notification intent is durable)
  const intent = buildIntent(
    observation,
    score,
    ingestion.opportunityId,
    ingestion.notificationId,
    clock.now(),
  );

  // Check alert age: skip if event is too old (but still record the intent as durable)
  const maxAge = alertMaxAgeSeconds ?? 900;
  const eventAgeSeconds = (clock.now().getTime() - connectorReceivedAt.getTime()) / 1000;
  if (eventAgeSeconds > maxAge) {
    await repo.updateNotificationResult(ingestion.notificationId, {
      status: 'EXPIRED',
      errorMessage: `event age ${eventAgeSeconds}s exceeds max ${maxAge}s`,
    });
    return {
      outcome: 'CREATED_NO_ALERT',
      observation,
      opportunityId: ingestion.opportunityId,
      score,
      notificationIntent: intent,
      timestamps: {
        connectorReceivedAt,
        normalizedAt,
        fastScoredAt,
        dedupedAt,
        persistedAt,
      },
    };
  }

  await repo.markNotificationSending(ingestion.notificationId);
  const telegramRequestStartedAt = clock.now();
  const tgStart = clock.hrtimeMs();
  let receipt: NotificationReceipt;
  try {
    receipt = await notifier.send(intent);
  } catch (err) {
    // A dispatcher must return FAILED receipts, but a throwing one must never
    // strand the intent in SENDING — synthesize the receipt and persist it.
    receipt = {
      status: 'FAILED',
      errorCode: err instanceof Error ? err.name : 'UNKNOWN',
      errorMessage: err instanceof Error ? err.message : String(err),
      telegramRequestStartedAt,
      telegramAcceptedAt: clock.now(),
    };
  }
  const telegramAcceptedAt = clock.now();
  if (metrics) {
    metrics.telegramSendDuration.observe((clock.hrtimeMs() - tgStart) / 1000);
  }

  // 7. Update delivery result
  await repo.updateNotificationResult(ingestion.notificationId, receipt);

  if (metrics && receipt.status === 'SENT') {
    metrics.alertsSent.labels(score.band).inc();
    const internalLatency =
      (telegramAcceptedAt.getTime() - connectorReceivedAt.getTime()) / 1000;
    metrics.internalAlertDuration.observe(internalLatency);
  }

  return {
    outcome: 'CREATED_AND_ALERTED',
    observation,
    opportunityId: ingestion.opportunityId,
    score,
    notificationIntent: intent,
    notificationReceipt: receipt,
    timestamps: {
      connectorReceivedAt,
      normalizedAt,
      fastScoredAt,
      dedupedAt,
      persistedAt,
      telegramRequestStartedAt,
      telegramAcceptedAt,
    },
  };
}
