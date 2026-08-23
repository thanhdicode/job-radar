import type {
  NotificationReceipt,
  NormalizedObservation,
  FastScoreResult,
} from '@job-radar/contracts';
import type { ProcessRepository } from '@job-radar/core';

/**
 * In-memory ProcessRepository for unit tests that need to drive the full
 * processOpportunity pipeline without a database. Tracks ingested
 * observations and notifications so tests can assert on them.
 */
export interface InMemoryIngestionRecord {
  observationId: string;
  opportunityId: string;
  isNewObservation: boolean;
  notificationCreated: boolean;
  notificationId: string | null;
  observation: NormalizedObservation;
  score: FastScoreResult;
  receipt?: NotificationReceipt;
}

export class InMemoryProcessRepo implements ProcessRepository {
  readonly records: InMemoryIngestionRecord[] = [];
  private observationCounter = 0;
  private notificationCounter = 0;
  private readonly seenEventIds = new Set<string>();

  async processIngestion(params: {
    workspaceId: string;
    observation: NormalizedObservation;
    score: FastScoreResult;
    shouldNotify: boolean;
    dedupMergeWindowSeconds?: number;
  }): Promise<{
    observationId: string;
    opportunityId: string;
    isNewObservation: boolean;
    notificationCreated: boolean;
    notificationId: string | null;
    merged?: boolean;
  }> {
    const eventId = params.observation.sourceEventId;
    const isNewObservation = !this.seenEventIds.has(eventId);
    this.seenEventIds.add(eventId);

    this.observationCounter += 1;
    const observationId = `obs-${this.observationCounter}`;
    const opportunityId = `opp-${this.observationCounter}`;
    let notificationId: string | null = null;
    let notificationCreated = false;
    if (params.shouldNotify && isNewObservation) {
      this.notificationCounter += 1;
      notificationId = `notif-${this.notificationCounter}`;
      notificationCreated = true;
    }
    const record: InMemoryIngestionRecord = {
      observationId,
      opportunityId,
      isNewObservation,
      notificationCreated,
      notificationId,
      observation: params.observation,
      score: params.score,
    };
    this.records.push(record);
    return { observationId, opportunityId, isNewObservation, notificationCreated, notificationId };
  }

  async updateNotificationResult(notificationId: string, receipt: NotificationReceipt): Promise<void> {
    const record = this.records.find((r) => r.notificationId === notificationId);
    if (record) record.receipt = receipt;
  }

  async markNotificationSending(_notificationId: string): Promise<void> {
    // No-op for in-memory tests.
  }

  reset(): void {
    this.records.length = 0;
    this.observationCounter = 0;
    this.notificationCounter = 0;
    this.seenEventIds.clear();
  }
}
