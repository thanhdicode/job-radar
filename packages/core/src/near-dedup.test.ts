import { describe, it, expect } from 'vitest';
import { simhash, hammingDistance, isNearDuplicate } from './simhash.js';
import { NearDedupEngine } from './near-dedup.js';

describe('simhash', () => {
  it('produces a stable 64-bit fingerprint for identical text', () => {
    const fp1 = simhash('tuyển nhân viên bán hàng tại hà nội');
    const fp2 = simhash('tuyển nhân viên bán hàng tại hà nội');
    expect(fp1).toBe(fp2);
    expect(typeof fp1).toBe('bigint');
  });

  it('is case-insensitive and punctuation-insensitive', () => {
    const fp1 = simhash('Tuyển Nhân Viên Bán Hàng!');
    const fp2 = simhash('tuyển nhân viên bán hàng');
    expect(fp1).toBe(fp2);
  });

  it('produces different fingerprints for different text', () => {
    const fp1 = simhash('tuyển nhân viên bán hàng');
    const fp2 = simhash('thời tiết hôm nay đẹp quá');
    expect(fp1).not.toBe(fp2);
  });
});

describe('hammingDistance', () => {
  it('returns 0 for identical fingerprints', () => {
    const fp = simhash('hello world');
    expect(hammingDistance(fp, fp)).toBe(0);
  });

  it('counts differing bits between two fingerprints', () => {
    const fp1 = simhash('tuyển nhân viên bán hàng tại hà nội lương cao');
    const fp2 = simhash('tuyển nhân viên bán hàng tại hà nội lương cao tốc thực');
    // Single-token addition → small Hamming distance.
    expect(hammingDistance(fp1, fp2)).toBe(2);
  });

  it('returns high distance for completely different text', () => {
    const fp1 = simhash('tuyển nhân viên bán hàng tại hà nội lương cao');
    const fp2 = simhash('thời tiết hôm nay đẹp quá');
    expect(hammingDistance(fp1, fp2)).toBe(26);
  });
});

describe('isNearDuplicate', () => {
  it('returns true for identical fingerprints (distance 0)', () => {
    const fp = simhash('tuyển nhân viên bán hàng');
    expect(isNearDuplicate(fp, fp)).toBe(true);
  });

  it('returns true when distance is within default threshold (3)', () => {
    const fp1 = simhash('tuyển nhân viên bán hàng tại hà nội lương cao');
    const fp2 = simhash('tuyển nhân viên bán hàng tại hà nội lương cao tốc thực');
    expect(hammingDistance(fp1, fp2)).toBe(2);
    expect(isNearDuplicate(fp1, fp2)).toBe(true);
  });

  it('returns true when distance equals threshold (boundary)', () => {
    const fp1 = simhash('tuyển nhân viên bán hàng tại hà nội lương cao');
    const fp2 = simhash('tuyển nhân viên bán hàng tại hà nội lương cao trung thu');
    expect(hammingDistance(fp1, fp2)).toBe(3);
    expect(isNearDuplicate(fp1, fp2)).toBe(true);
  });

  it('returns false when distance exceeds threshold', () => {
    const fp1 = simhash('tuyển nhân viên bán hàng tại hà nội lương cao');
    const fp2 = simhash('tuyển nhân viên bán hàng tại hà nội lương cao tết');
    expect(hammingDistance(fp1, fp2)).toBe(4);
    expect(isNearDuplicate(fp1, fp2)).toBe(false);
  });

  it('respects a custom threshold', () => {
    const fp1 = simhash('tuyển nhân viên bán hàng tại hà nội lương cao');
    const fp2 = simhash('tuyển nhân viên bán hàng tại hà nội lương cao tết');
    expect(hammingDistance(fp1, fp2)).toBe(4);
    expect(isNearDuplicate(fp1, fp2, 4)).toBe(true);
    expect(isNearDuplicate(fp1, fp2, 3)).toBe(false);
  });
});

describe('NearDedupEngine', () => {
  it('returns false for the first insertion of a novel fingerprint', () => {
    const engine = new NearDedupEngine();
    expect(engine.add(simhash('tuyển nhân viên bán hàng'))).toBe(false);
  });

  it('returns true when a near-duplicate is added', () => {
    const engine = new NearDedupEngine();
    const fp1 = simhash('tuyển nhân viên bán hàng tại hà nội lương cao');
    const fp2 = simhash('tuyển nhân viên bán hàng tại hà nội lương cao tốc thực');
    expect(engine.add(fp1)).toBe(false);
    expect(engine.add(fp2)).toBe(true);
  });

  it('returns false for completely different text', () => {
    const engine = new NearDedupEngine();
    const fp1 = simhash('tuyển nhân viên bán hàng tại hà nội lương cao');
    const fp2 = simhash('thời tiết hôm nay đẹp quá');
    expect(engine.add(fp1)).toBe(false);
    expect(engine.add(fp2)).toBe(false);
  });

  it('tracks metrics correctly', () => {
    const engine = new NearDedupEngine();
    const fp1 = simhash('tuyển nhân viên bán hàng tại hà nội lương cao');
    const fp2 = simhash('tuyển nhân viên bán hàng tại hà nội lương cao tốc thực');
    const fp3 = simhash('thời tiết hôm nay đẹp quá');

    engine.add(fp1);
    engine.add(fp2); // near dup
    engine.add(fp3); // novel

    const metrics = engine.getMetrics();
    expect(metrics.totalFingerprints).toBe(2); // fp2 not stored (dup)
    expect(metrics.nearDupsFound).toBe(1);
  });

  it('prunes fingerprints older than the TTL', () => {
    let clock = 0;
    const engine = new NearDedupEngine({ ttlMs: 1000, now: () => clock });

    const fp1 = simhash('tuyển nhân viên bán hàng');
    const fp2 = simhash('thời tiết hôm nay đẹp quá');

    clock = 0;
    expect(engine.add(fp1)).toBe(false);

    // Advance past the TTL.
    clock = 1001;
    expect(engine.add(fp2)).toBe(false);

    const metrics = engine.getMetrics();
    expect(metrics.totalFingerprints).toBe(1); // fp1 pruned
    expect(metrics.nearDupsPruned).toBe(1);
  });

  it('evicts oldest fingerprints when max size is exceeded (LRU)', () => {
    const engine = new NearDedupEngine({ maxSize: 3 });

    const texts = [
      'một hai ba bốn năm',
      'sáu bảy tám chín mười',
      'mười một mười hai mười ba',
      'mười bốn mười lăm mười sáu',
      'mười bảy mười tám mười chín',
    ];

    for (const text of texts) {
      engine.add(simhash(text));
    }

    const metrics = engine.getMetrics();
    expect(metrics.totalFingerprints).toBe(3);
  });

  it('does not store an exact duplicate of an existing fingerprint', () => {
    const engine = new NearDedupEngine();
    const fp = simhash('tuyển nhân viên bán hàng');
    expect(engine.add(fp)).toBe(false);
    expect(engine.add(fp)).toBe(true); // exact dup → near dup
    expect(engine.getMetrics().totalFingerprints).toBe(1);
  });

  it('addText computes simhash and adds in one call', () => {
    const engine = new NearDedupEngine();
    expect(engine.addText('tuyển nhân viên bán hàng')).toBe(false);
    expect(engine.addText('thời tiết hôm nay đẹp quá')).toBe(false); // different enough
  });
});
