export { normalizeEvent, normalizePreservingAccents, foldAccents, computeFingerprintExact, computeFingerprintNear, extractUrls, extractPhones, extractHandles } from './normalizer.js';
export { fastScore, scoreObservation } from './scoring.js';
export {
  SCORING_VERSION,
  CATEGORY_WEIGHTS,
  BUYER_INTENT_PHRASES,
  SERVICE_PHRASES,
  TRANSACTION_CONTACT_PHRASES,
  URGENCY_PHRASES,
  BUDGET_PHRASES,
  HARD_NEGATIVE_JOB_SEEKER,
  HARD_NEGATIVE_SELF_PROMO,
  HARD_NEGATIVE_EDUCATION,
} from './keywords.js';
export { ExactDedupEngine } from './dedup.js';
export { NearDedupEngine } from './near-dedup.js';
export type { NearDedupMetrics } from './near-dedup.js';
export { simhash, hammingDistance, isNearDuplicate } from './simhash.js';
export type { DedupEngine, DedupFingerprints } from './dedup.js';
export { computeCanonicalDedupKey, normalizeDedupText } from './dedup-key.js';
export { SystemClock, FakeClock } from './clock.js';
export { processOpportunity } from './process-opportunity.js';
export type {
  ProcessDeps,
  ProcessRepository,
  HotPathMetricsPort,
  HistogramPort,
  CounterPort,
} from './process-opportunity.js';
export { InMemoryFeedbackStore } from './feedback-store.js';
export type { FeedbackStore, FeedbackStats } from './feedback-store.js';
export { computeSourcePriorScore, InMemorySourcePriorStore } from './source-prior.js';
export type { SourcePriorStats } from './source-prior.js';
