import type { FastScoreResult, ScoreCategory, NormalizedObservation } from '@job-radar/contracts';
import { bandFromScore } from '@job-radar/contracts';
import {
  SCORING_VERSION,
  CATEGORY_WEIGHTS,
  BUYER_INTENT_PHRASES,
  SERVICE_PHRASES,
  TRANSACTION_CONTACT_PHRASES,
  URGENCY_PHRASES,
  BUDGET_PHRASES,
  BUDGET_REGEXES,
  HARD_NEGATIVE_JOB_SEEKER,
  HARD_NEGATIVE_SELF_PROMO,
  HARD_NEGATIVE_EDUCATION,
  BUYER_INTENT_QUESTION_CONTEXT,
} from './keywords.js';

export interface ScoringInput {
  textSearch: string;
  textNormalized: string;
  sourcePublishedAt?: Date | undefined;
  now: Date;
  /** Pre-computed source prior score (0-10). Pass 0 if unknown. */
  sourcePriorScore?: number;
  /**
   * Per-category weight overrides (feedback-loop output). Missing keys fall
   * back to the static CATEGORY_WEIGHTS table; the function stays deterministic
   * and pure for identical inputs.
   */
  categoryWeights?: Record<string, number> | undefined;
}

function matchPhrases(text: string, phrases: string[]): string[] {
  const matched: string[] = [];
  for (const phrase of phrases) {
    if (text.includes(phrase)) {
      matched.push(phrase);
    }
  }
  return matched;
}

function matchRegexes(text: string, regexes: RegExp[]): string[] {
  const matched: string[] = [];
  for (const re of regexes) {
    const m = text.match(re);
    if (m) matched.push(m[0]);
  }
  return matched;
}

function freshnessScore(sourcePublishedAt: Date | undefined, now: Date): number {
  if (!sourcePublishedAt) return 0;
  const ageMs = now.getTime() - sourcePublishedAt.getTime();
  if (ageMs < 0) return 5;
  const ageMin = ageMs / 60000;
  if (ageMin <= 1) return 5;
  if (ageMin <= 5) return 4;
  if (ageMin <= 15) return 3;
  if (ageMin <= 60) return 1;
  return 0;
}

export function fastScore(input: ScoringInput): FastScoreResult {
  const { textSearch, sourcePublishedAt, now } = input;
  const weights: Record<string, number> = { ...CATEGORY_WEIGHTS, ...input.categoryWeights };
  const categories: ScoreCategory[] = [];
  const suppressionReasons: string[] = [];

  // --- Category scoring (each category contributes at most once) ---

  const buyerMatched = matchPhrases(textSearch, BUYER_INTENT_PHRASES);
  categories.push({
    category: 'BUYER_INTENT',
    awarded: buyerMatched.length > 0 ? (weights.BUYER_INTENT ?? 0) : 0,
    max: CATEGORY_WEIGHTS.BUYER_INTENT,
    matchedTerms: buyerMatched,
    evidence: buyerMatched,
  });

  const serviceMatched = matchPhrases(textSearch, SERVICE_PHRASES);
  categories.push({
    category: 'SERVICE_MATCH',
    awarded: serviceMatched.length > 0 ? (weights.SERVICE_MATCH ?? 0) : 0,
    max: CATEGORY_WEIGHTS.SERVICE_MATCH,
    matchedTerms: serviceMatched,
    evidence: serviceMatched,
  });

  const contactMatched = matchPhrases(textSearch, TRANSACTION_CONTACT_PHRASES);
  categories.push({
    category: 'TRANSACTION_CONTACT',
    awarded: contactMatched.length > 0 ? (weights.TRANSACTION_CONTACT ?? 0) : 0,
    max: CATEGORY_WEIGHTS.TRANSACTION_CONTACT,
    matchedTerms: contactMatched,
    evidence: contactMatched,
  });

  const urgencyMatched = matchPhrases(textSearch, URGENCY_PHRASES);
  categories.push({
    category: 'URGENCY',
    awarded: urgencyMatched.length > 0 ? (weights.URGENCY ?? 0) : 0,
    max: CATEGORY_WEIGHTS.URGENCY,
    matchedTerms: urgencyMatched,
    evidence: urgencyMatched,
  });

  const budgetPhraseMatched = matchPhrases(textSearch, BUDGET_PHRASES);
  const budgetRegexMatched = matchRegexes(textSearch, BUDGET_REGEXES);
  const budgetMatched = [...budgetPhraseMatched, ...budgetRegexMatched];
  categories.push({
    category: 'BUDGET_COMMERCIAL',
    awarded: budgetMatched.length > 0 ? (weights.BUDGET_COMMERCIAL ?? 0) : 0,
    max: CATEGORY_WEIGHTS.BUDGET_COMMERCIAL,
    matchedTerms: budgetMatched,
    evidence: budgetMatched,
  });

  // Source prior: use pre-computed score from source_prior table.
  const sourcePriorAwarded = input.sourcePriorScore ?? 0;
  categories.push({
    category: 'SOURCE_PRIOR',
    awarded: sourcePriorAwarded,
    max: CATEGORY_WEIGHTS.SOURCE_PRIOR,
    matchedTerms: [],
    evidence: [`${sourcePriorAwarded}/10`],
  });

  const relevanceScore = categories.reduce((sum, c) => sum + c.awarded, 0);
  const freshness = freshnessScore(sourcePublishedAt, now);
  categories.push({
    category: 'FRESHNESS',
    awarded: freshness,
    max: CATEGORY_WEIGHTS.FRESHNESS,
    matchedTerms: [],
    evidence: [`${freshness}/5`],
  });

  // --- Hard negative layer (runs before final band) ---

  const hasBuyerIntent = buyerMatched.length > 0;
  const hasQuestionContext = matchPhrases(textSearch, BUYER_INTENT_QUESTION_CONTEXT).length > 0;

  const jobSeekerMatched = matchPhrases(textSearch, HARD_NEGATIVE_JOB_SEEKER);
  const educationMatched = matchPhrases(textSearch, HARD_NEGATIVE_EDUCATION);
  // Self-promo only triggers when there is no buyer-intent question context.
  const selfPromoMatched = hasQuestionContext
    ? []
    : matchPhrases(textSearch, HARD_NEGATIVE_SELF_PROMO);

  let suppressed = false;
  let cappedAtReview = false;

  if (jobSeekerMatched.length > 0) {
    if (hasBuyerIntent) {
      cappedAtReview = true;
      suppressionReasons.push('JOB_SEEKER_WITH_BUYER_INTENT_AMBIGUOUS');
    } else {
      suppressed = true;
      suppressionReasons.push('JOB_SEEKER_SELF_PROMOTION');
    }
  }

  if (educationMatched.length > 0 && !hasBuyerIntent) {
    suppressed = true;
    suppressionReasons.push('EDUCATION_CONTENT');
  }

  if (selfPromoMatched.length > 0) {
    if (hasBuyerIntent && hasQuestionContext) {
      // Buyer-intent question overrides self-promo; do not suppress.
    } else if (hasBuyerIntent) {
      cappedAtReview = true;
      suppressionReasons.push('SELF_PROMO_AMBIGUOUS');
    } else {
      suppressed = true;
      suppressionReasons.push('SELF_PROMOTION');
    }
  }

  let total = relevanceScore + freshness;
  if (cappedAtReview) {
    total = Math.min(total, 74);
  }
  if (suppressed) {
    total = 0;
  }
  total = Math.max(0, Math.min(100, total));

  const band = suppressed ? 'STORE_ONLY' : bandFromScore(total);

  return {
    scoringVersion: SCORING_VERSION,
    relevanceScore,
    freshnessScore: freshness,
    total,
    band,
    suppressed,
    suppressionReasons,
    categories,
  };
}

export function scoreObservation(
  obs: NormalizedObservation,
  now: Date,
  categoryWeights?: Record<string, number>,
): FastScoreResult {
  return fastScore({
    textSearch: obs.textSearch,
    textNormalized: obs.textNormalized,
    sourcePublishedAt: obs.sourcePublishedAt,
    now,
    ...(categoryWeights !== undefined ? { categoryWeights } : {}),
  });
}
