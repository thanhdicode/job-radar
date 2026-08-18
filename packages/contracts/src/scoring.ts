export type ScoreBand = 'CRITICAL' | 'HOT' | 'REVIEW' | 'STORE_ONLY';

export interface ScoreCategory {
  category: string;
  awarded: number;
  max: number;
  matchedTerms: string[];
  evidence: string[];
}

export interface FastScoreResult {
  scoringVersion: string;
  relevanceScore: number;
  freshnessScore: number;
  total: number;
  band: ScoreBand;
  suppressed: boolean;
  suppressionReasons: string[];
  categories: ScoreCategory[];
}

export const SCORE_BANDS = {
  CRITICAL: 90,
  HOT: 75,
  REVIEW: 55,
} as const;

export function bandFromScore(total: number): ScoreBand {
  if (total >= SCORE_BANDS.CRITICAL) return 'CRITICAL';
  if (total >= SCORE_BANDS.HOT) return 'HOT';
  if (total >= SCORE_BANDS.REVIEW) return 'REVIEW';
  return 'STORE_ONLY';
}
