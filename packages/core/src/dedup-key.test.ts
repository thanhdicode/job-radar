import { describe, it, expect } from 'vitest';
import {
  computeCanonicalDedupKey,
  normalizeDedupText,
} from './dedup-key.js';

describe('normalizeDedupText', () => {
  it('folds Vietnamese diacritics', () => {
    expect(normalizeDedupText('Cần người làm website bán hàng')).toBe(
      'can nguoi lam website ban hang',
    );
  });

  it('strips punctuation and collapses whitespace', () => {
    expect(normalizeDedupText('Senior React Dev — (HN/HCM)!!!')).toBe('senior react dev hn hcm');
  });

  it('keeps c++ and c# tokens', () => {
    const out = normalizeDedupText('C++ / C# developer');
    expect(out).toContain('c++');
    expect(out).toContain('c#');
  });
});

describe('computeCanonicalDedupKey', () => {
  it('same job on two boards → same key regardless of formatting noise', () => {
    const a = computeCanonicalDedupKey('Acme Corp', 'Senior React Developer (Remote)');
    const b = computeCanonicalDedupKey('acme corp.', '[Hiring] Senior React Developer - Remote');
    expect(a).not.toBeNull();
    expect(a).toBe(b);
  });

  it('Vietnamese cross-post folds to same key', () => {
    const a = computeCanonicalDedupKey('Công ty ABC', 'Cần tuyển Senior React Dev làm việc remote');
    const b = computeCanonicalDedupKey('Cong Ty ABC', 'Can tuyen senior react dev lam viec remote');
    expect(a).toBe(b);
  });

  it('different companies → different keys even for same title', () => {
    const a = computeCanonicalDedupKey('Stripe', 'Backend Engineer');
    const b = computeCanonicalDedupKey('Shopify', 'Backend Engineer');
    expect(a).not.toBe(b);
  });

  it('no company → still stable key', () => {
    const a = computeCanonicalDedupKey(undefined, 'Freelance Flutter App Needed');
    const b = computeCanonicalDedupKey(undefined, 'freelance flutter app needed!!');
    expect(a).toBe(b);
  });

  it('returns null for degenerate inputs', () => {
    expect(computeCanonicalDedupKey(undefined, '')).toBeNull();
    expect(computeCanonicalDedupKey(undefined, 'hi')).toBeNull();
  });

  it('uses only the first line when text is multiline', () => {
    const a = computeCanonicalDedupKey(undefined, 'Node.js Contractor\nBudget: $50/hr\nDM me');
    const b = computeCanonicalDedupKey(undefined, 'node js contractor');
    expect(a).toBe(b);
  });
});
