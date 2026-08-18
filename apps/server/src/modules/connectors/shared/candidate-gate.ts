/**
 * Lightweight high-recall lexical admission gate for streaming connectors.
 *
 * The gate is NOT a scorer. It only decides whether an incoming social post is
 * worth running through the full FastScore pipeline. It intentionally prefers
 * false positives over false negatives: obviously irrelevant content is dropped
 * before touching PostgreSQL, but anything buyer/service related is admitted.
 *
 * The gate is pure, deterministic, allocation-conscious and shared between
 * Bluesky and Mastodon.
 */

import {
  BUYER_INTENT_PHRASES,
  SERVICE_PHRASES,
  TRANSACTION_CONTACT_PHRASES,
  URGENCY_PHRASES,
  BUDGET_PHRASES,
  HARD_NEGATIVE_JOB_SEEKER,
  HARD_NEGATIVE_SELF_PROMO,
  HARD_NEGATIVE_EDUCATION,
  foldAccents,
} from '@job-radar/core';

const SUPPORTING_PHRASES: readonly string[] = [
  ...TRANSACTION_CONTACT_PHRASES,
  ...URGENCY_PHRASES,
  ...BUDGET_PHRASES,
];

const NEGATIVE_PHRASES: readonly string[] = [
  ...HARD_NEGATIVE_JOB_SEEKER,
  ...HARD_NEGATIVE_SELF_PROMO,
  ...HARD_NEGATIVE_EDUCATION,
];

export interface CandidateGateResult {
  /** True when the text is worth sending to FastScore. */
  candidate: boolean;
  /** True when the text contains a hard-negative phrase. */
  hardNegative: boolean;
  /** Human-readable reason code for observability. */
  reason: 'positive' | 'hard_negative' | 'no_signal';
}

/**
 * Evaluate whether a raw social post should be admitted to the full pipeline.
 *
 * Normalizes Unicode, accents and case, then performs a simple substring scan
 * against the approved taxonomy. Admission is intentionally high-recall:
 * - hard negatives are rejected first;
 * - any buyer-intent phrase is admitted;
 * - a service phrase is admitted only when paired with contact/urgency/budget
 *   evidence, so that bare technology mentions do not flood the pipeline.
 *
 * The phrase lists are small enough that a scan is fast; if they grow
 * substantially we can swap in Aho-Corasick without changing this interface.
 */
export function evaluateCandidate(text: string): CandidateGateResult {
  const folded = foldAccents(text.normalize('NFKC').toLowerCase());
  for (const phrase of NEGATIVE_PHRASES) {
    if (folded.includes(phrase)) {
      return { candidate: false, hardNegative: true, reason: 'hard_negative' };
    }
  }

  let hasBuyerIntent = false;
  for (const phrase of BUYER_INTENT_PHRASES) {
    if (folded.includes(phrase)) {
      hasBuyerIntent = true;
      break;
    }
  }
  if (hasBuyerIntent) {
    return { candidate: true, hardNegative: false, reason: 'positive' };
  }

  let hasService = false;
  for (const phrase of SERVICE_PHRASES) {
    if (folded.includes(phrase)) {
      hasService = true;
      break;
    }
  }

  if (hasService) {
    for (const phrase of SUPPORTING_PHRASES) {
      if (folded.includes(phrase)) {
        return { candidate: true, hardNegative: false, reason: 'positive' };
      }
    }
  }

  return { candidate: false, hardNegative: false, reason: 'no_signal' };
}

/** Convenience boolean wrapper used by connectors. */
export function likelyOpportunityCandidate(text: string): boolean {
  return evaluateCandidate(text).candidate;
}
