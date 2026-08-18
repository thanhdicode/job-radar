import { fastScore } from './packages/core/src/scoring.js';
import { foldAccents } from './packages/core/src/normalizer.js';

const NOW = new Date('2026-08-11T09:00:00Z');

const tests = [
  'Em nhan lam website gia sinh vien, dang tim them job freelance, ai can ib em.',
  'Minh dang tim viec React frontend. Open to work.',
  'Nhan lam web game gia re. Nhan code game. IB em.',
];

for (const text of tests) {
  const folded = foldAccents(text);
  const result = fastScore({ textSearch: folded, textNormalized: folded, now: NOW });
  console.log('TEXT:', text);
  console.log('BAND:', result.band);
  console.log('SUPPRESSED:', result.suppressed);
  console.log('RELEVANCE:', result.relevanceScore);
  console.log('REASONS:', result.suppressionReasons);
  console.log('');
}
