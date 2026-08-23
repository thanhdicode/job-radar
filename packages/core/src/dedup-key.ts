import { createHash } from 'node:crypto';

/**
 * Cross-source dedup key computation.
 *
 * Goal: the same job posted on multiple boards (Greenhouse + LinkedIn-style
 * cross-posting, or a company posting on Remotive AND RemoteOK) collapses to
 * ONE opportunity. Key = sha256(normalizedCompany | normalizedTitle).
 *
 * Normalization is deliberately aggressive on formatting but conservative on
 * meaning: fold Vietnamese diacritics, strip punctuation/emoji, drop common
 * hiring noise tokens at the edges, collapse whitespace.
 */

/** Tokens stripped at the START of a title (case-insensitive, diacritics already folded). */
const LEAD_NOISE = [
  'hiring',
  'job',
  'vacancy',
  'tuyen dung',
  'tuyen',
  'can tuyen',
  'can nguoi',
  'tim nguoi',
  'tim dev',
  'looking for',
  'seeking',
  'we are hiring',
];

/** Tokens stripped at the END of a title. */
const TAIL_NOISE = [
  '(remote)',
  '- remote',
  'remote',
  'full remote',
  'work from home',
  'wfh',
  'tuyen gap',
  'urgent',
];

export function normalizeDedupText(input: string): string {
  let s = input.toLowerCase();
  // Fold Vietnamese + Latin diacritics: NFD decomposition removes combining marks; đ→d by hand.
  s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
  // Strip emoji/symbols/punctuation → spaces (keep a-z 0-9 + whitespace + +/# for c++/c#).
  s = s.replace(/[^\p{L}\p{N}\s+#]+/gu, ' ');
  return s.replace(/\s+/g, ' ').trim();
}

function stripEdges(s: string): string {
  let out = ` ${s} `;
  let changed = true;
  while (changed && out.trim().length > 0) {
    changed = false;
    const trimmed = out.trim();
    for (const lead of LEAD_NOISE) {
      if (trimmed.startsWith(`${lead} `)) {
        out = trimmed.slice(lead.length + 1);
        changed = true;
        break;
      }
    }
    if (changed) continue;
    for (const tail of TAIL_NOISE) {
      if (trimmed.endsWith(` ${tail}`)) {
        out = trimmed.slice(0, trimmed.length - tail.length - 1);
        changed = true;
        break;
      }
    }
  }
  return out.trim();
}

/**
 * Compute the canonical dedup key.
 * @param company Company/poster display name when known (author displayName or platformId).
 * @param titleOrText Job title; falls back to first line of normalized text.
 */
export function computeCanonicalDedupKey(
  company: string | undefined,
  titleOrText: string,
): string | null {
  const titleSource = titleOrText.split('\n')[0]?.trim() ?? '';
  if (titleSource.length < 8) return null;

  const normTitle = stripEdges(normalizeDedupText(titleSource));
  if (normTitle.length < 4) return null;

  const normCompany = company ? stripEdges(normalizeDedupText(company)) : '';
  const payload = `${normCompany}|${normTitle}`;
  return createHash('sha256').update(payload).digest('hex').slice(0, 32);
}
