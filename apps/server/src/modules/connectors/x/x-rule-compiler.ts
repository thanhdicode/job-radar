import type { CompiledXRule } from './x-types.js';
import { X_RULE_FAMILIES, type XRuleFamily } from './x-rule-definitions.js';

export interface CompileXRulesOptions {
  namespace: string;
  maxRuleLength: number;
  includeRetweets: boolean;
  includeReplies: boolean;
  languageMode: 'none' | 'hint' | 'strict';
}

export interface RuleLintResult {
  ok: boolean;
  reasons: string[];
}

const BROAD_SINGLE_TERMS = new Set([
  'developer',
  'website',
  'app',
  'freelance',
  'freelancer',
  'help',
  'job',
  'web',
  'bot',
  'automation',
  'tool',
]);

const INTENT_WORDS = [
  'need',
  'looking for',
  'seeking',
  'hiring',
  'cần',
  'tìm',
  'thuê',
  'ai nhận',
  'bên nào',
];

const SERVICE_WORDS = [
  'website',
  'web',
  'developer',
  'dev',
  'freelancer',
  'app',
  'bot',
  'automation',
  'tool',
  'landing page',
  'api',
  'crawl',
];

export function compileXRules(
  families: readonly XRuleFamily[] = X_RULE_FAMILIES,
  options: CompileXRulesOptions,
): CompiledXRule[] {
  const seenPhrases = new Set<string>();
  const sortedFamilies = [...families].sort((a, b) =>
    `${a.language}:${a.category}`.localeCompare(`${b.language}:${b.category}`),
  );
  const rules: CompiledXRule[] = [];

  for (const family of sortedFamilies) {
    const phrases = uniqueNormalized(family.phrases, seenPhrases);
    if (phrases.length === 0) continue;
    const chunks = chunkPhrases(phrases, family.language, options);
    chunks.forEach((chunk, idx) => {
      const suffix = String(idx + 1).padStart(2, '0');
      const tag = `${options.namespace}:v1:${family.language}:${family.category}:${suffix}`;
      const localId = `${family.language}:${family.category}:${suffix}`;
      rules.push({
        localId,
        tag,
        value: buildRuleValue(chunk, family.language, options),
        language: family.language,
        category: family.category,
        broadness: chunk.length > 5 ? 'medium' : 'narrow',
        charCount: buildRuleValue(chunk, family.language, options).length,
        phrases: chunk,
      });
    });
  }

  const tagSeen = new Set<string>();
  for (const rule of rules) {
    if (tagSeen.has(rule.tag)) {
      throw new Error(`duplicate X rule tag: ${rule.tag}`);
    }
    tagSeen.add(rule.tag);
    if (rule.value.length > options.maxRuleLength) {
      throw new Error(`X rule ${rule.tag} exceeds ${options.maxRuleLength} characters`);
    }
    const lint = lintXRule(rule.value, rule.phrases);
    if (!lint.ok) {
      throw new Error(`unsafe X rule ${rule.tag}: ${lint.reasons.join('; ')}`);
    }
  }
  return rules.sort((a, b) => a.tag.localeCompare(b.tag));
}

export function lintXRule(value: string, phrases: readonly string[] = []): RuleLintResult {
  const reasons: string[] = [];
  const normalized = value
    .replace(/\([^)]*\)/g, (m) => m)
    .replace(/-is:\w+/g, '')
    .replace(/lang:\w+/g, '')
    .replace(/[()"]/g, '')
    .trim()
    .toLowerCase();

  if (!normalized) reasons.push('empty rule');
  if (BROAD_SINGLE_TERMS.has(normalized)) {
    reasons.push(`dangerously broad single term: ${normalized}`);
  }
  if (/\b(or)\s+\1\b/i.test(value)) {
    reasons.push('suspicious repeated OR operator');
  }
  if (/\*\s*$/.test(value) || value.includes('* OR')) {
    reasons.push('wildcard catch-all pattern is not allowed');
  }

  const phraseEvidence = phrases.length > 0 ? phrases : extractQuotedPhrases(value);
  const specific = phraseEvidence.some((phrase) => {
    const lower = phrase.toLowerCase();
    return INTENT_WORDS.some((intent) => lower.includes(intent)) &&
      SERVICE_WORDS.some((service) => lower.includes(service));
  });
  if (!specific) {
    reasons.push('rule lacks buyer-intent + service specificity');
  }

  return { ok: reasons.length === 0, reasons };
}

function uniqueNormalized(phrases: readonly string[], globalSeen: Set<string>): string[] {
  const out: string[] = [];
  for (const phrase of phrases) {
    const cleaned = phrase.normalize('NFKC').replace(/\s+/g, ' ').trim();
    const key = cleaned.toLowerCase();
    if (!cleaned || globalSeen.has(key)) continue;
    globalSeen.add(key);
    out.push(cleaned);
  }
  return out.sort((a, b) => a.localeCompare(b));
}

function chunkPhrases(
  phrases: readonly string[],
  language: 'vi' | 'en',
  options: CompileXRulesOptions,
): string[][] {
  const chunks: string[][] = [];
  let current: string[] = [];
  for (const phrase of phrases) {
    const candidate = [...current, phrase];
    const value = buildRuleValue(candidate, language, options);
    if (current.length > 0 && value.length > options.maxRuleLength) {
      chunks.push(current);
      current = [phrase];
      continue;
    }
    current = candidate;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

function buildRuleValue(
  phrases: readonly string[],
  language: 'vi' | 'en',
  options: CompileXRulesOptions,
): string {
  const quoted = phrases.map((p) => `"${escapePhrase(p)}"`).join(' OR ');
  const parts = [`(${quoted})`];
  if (!options.includeRetweets) parts.push('-is:retweet');
  if (!options.includeReplies) parts.push('-is:reply');
  if (options.languageMode === 'strict' || (options.languageMode === 'hint' && language === 'en')) {
    parts.push(`lang:${language}`);
  }
  return parts.join(' ');
}

function escapePhrase(phrase: string): string {
  return phrase.replace(/"/g, '').trim();
}

function extractQuotedPhrases(value: string): string[] {
  const matches = value.match(/"([^"]+)"/g) ?? [];
  return matches.map((m) => m.slice(1, -1));
}

