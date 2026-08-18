import { describe, it, expect } from 'vitest';
import {
  normalizePreservingAccents,
  foldAccents,
  computeFingerprintExact,
  computeFingerprintNear,
  extractUrls,
  extractHandles,
} from './normalizer.js';

describe('normalizePreservingAccents', () => {
  it('lowercases and collapses whitespace, preserves Vietnamese diacritics', () => {
    expect(normalizePreservingAccents('  Cần   Người  Làm  ')).toBe('cần người làm');
  });
});

describe('foldAccents', () => {
  it('folds Vietnamese diacritics to ASCII', () => {
    expect(foldAccents('Cần người làm website')).toBe('can nguoi lam website');
  });

  it('folds đ to d', () => {
    expect(foldAccents('điện thoại')).toBe('dien thoai');
  });

  it('folds uppercase Đ', () => {
    expect(foldAccents('Đà Nẵng')).toBe('da nang');
  });
});

describe('fingerprints', () => {
  it('exact fingerprint includes URL, near does not', () => {
    const text = 'can nguoi lam website';
    const fp1 = computeFingerprintExact(text, 'https://example.com/a');
    const fp2 = computeFingerprintExact(text, 'https://example.com/b');
    const near1 = computeFingerprintNear(text);
    const near2 = computeFingerprintNear(text);
    expect(fp1).not.toBe(fp2);
    expect(near1).toBe(near2);
  });

  it('same text produces same near fingerprint (cross-source merge)', () => {
    const a = computeFingerprintNear('can nguoi lam website');
    const b = computeFingerprintNear('can nguoi lam website');
    expect(a).toBe(b);
  });
});

describe('extractUrls', () => {
  it('extracts http and https URLs', () => {
    const urls = extractUrls('see https://example.com and http://foo.bar/baz');
    expect(urls).toEqual(['https://example.com', 'http://foo.bar/baz']);
  });
});

describe('extractHandles', () => {
  it('extracts @handles', () => {
    const handles = extractHandles('contact @dev_person or @agency.team');
    expect(handles).toEqual(['@dev_person', '@agency.team']);
  });
});
