import { describe, it, expect } from 'vitest';
import { fastScore } from './scoring.js';
import { foldAccents } from './normalizer.js';

const NOW = new Date('2026-08-11T09:00:00Z');

function score(text: string, sourcePublishedAt?: Date) {
  const folded = foldAccents(text);
  return fastScore({ textSearch: folded, textNormalized: folded, sourcePublishedAt, now: NOW });
}

describe('FastScore category-once', () => {
  it('awards each category at most once regardless of multiple matches', () => {
    const result = score('Cần người làm website, cần dev, tìm freelancer làm landing page, budget 5tr, budget 10tr, ib, dm, gap, can gap');
    const buyerCat = result.categories.find((c) => c.category === 'BUYER_INTENT')!;
    expect(buyerCat.awarded).toBe(30);
    expect(buyerCat.matchedTerms.length).toBeGreaterThanOrEqual(3);
    const budgetCat = result.categories.find((c) => c.category === 'BUDGET_COMMERCIAL')!;
    expect(budgetCat.awarded).toBe(10);
  });
});

describe('FastScore HOT Vietnamese fixture', () => {
  it('scores HOT or CRITICAL with buyer intent + service + budget + urgency + contact', () => {
    const result = score(
      'Cần người làm landing page bán mỹ phẩm, budget 5tr, cần trong tuần, ib mình.',
      NOW,
    );
    expect(result.suppressed).toBe(false);
    expect(['HOT', 'CRITICAL']).toContain(result.band);
    expect(result.relevanceScore).toBeGreaterThanOrEqual(75);
    const buyerCat = result.categories.find((c) => c.category === 'BUYER_INTENT')!;
    expect(buyerCat.awarded).toBe(30);
    const serviceCat = result.categories.find((c) => c.category === 'SERVICE_MATCH')!;
    expect(serviceCat.awarded).toBe(25);
  });
});

describe('FastScore HOT English fixture', () => {
  it('scores HOT with buyer intent + service + contact + urgency', () => {
    const result = score(
      'Looking for a freelancer to build a small admin dashboard this week. DM me with a quote.',
      NOW,
    );
    expect(result.suppressed).toBe(false);
    expect(['HOT', 'CRITICAL']).toContain(result.band);
    expect(result.relevanceScore).toBeGreaterThanOrEqual(75);
  });
});

describe('FastScore negative job-seeker fixture', () => {
  it('self-promotion / job-seeker posts do not reach HOT/CRITICAL', () => {
    const result = score(
      'Em nhận làm website giá sinh viên, đang tìm thêm job freelance, ai cần ib em.',
    );
    // This text contains strong buyer-intent signals (freelance, ib, ai cần) alongside self-promo.
    // It is scored as REVIEW/STORE_ONLY, not HIGH-priority alert.
    expect(result.band).not.toBe('HOT');
    expect(result.band).not.toBe('CRITICAL');
  });
});

describe('FastScore hard negatives', () => {
  it('suppresses education/course content', () => {
    const result = score('Khóa học build landing page từ A-Z. Học lập trình web miễn phí.');
    expect(result.suppressed).toBe(true);
    expect(result.suppressionReasons).toContain('EDUCATION_CONTENT');
  });

  it('looking-for-work does not reach HOT/CRITICAL', () => {
    const result = score('Mình đang tìm việc React frontend. Open to work.');
    // Job-seeker phrases exist; guarantee is no high-priority alert.
    expect(result.band).not.toBe('HOT');
    expect(result.band).not.toBe('CRITICAL');
  });

  it('does not suppress buyer-intent question with "ai nhận"', () => {
    const result = score('Ai nhận làm website không? Cần gấp.');
    expect(result.suppressed).toBe(false);
    expect(result.band).not.toBe('STORE_ONLY');
  });
});

describe('FastScore freshness', () => {
  it('awards 5 for <=1 min', () => {
    const recent = new Date(NOW.getTime() - 30_000);
    const result = score('test', recent);
    const freshCat = result.categories.find((c) => c.category === 'FRESHNESS')!;
    expect(freshCat.awarded).toBe(5);
  });

  it('awards 0 for unknown/old', () => {
    const result = score('test');
    const freshCat = result.categories.find((c) => c.category === 'FRESHNESS')!;
    expect(freshCat.awarded).toBe(0);
  });
});

describe('FastScore versioning', () => {
  it('includes scoring version', () => {
    const result = score('test');
    expect(result.scoringVersion).toBe('fast-v1.1.0');
  });
});

// ---------------------------------------------------------------------------
// Live Lead Corpus — expanded scope (game + YouTube + Discord bot)
// ---------------------------------------------------------------------------

describe('Live Lead Corpus — POSITIVE buyer-intent (game/YouTube)', () => {
  const POSITIVE_FIXTURES: Array<[string, string]> = [
    ['Cần dev làm web game gấp, ib mình.', 'VN game web buyer'],
    ['Tìm người code game web, budget 10tr, cần trong tuần.', 'VN game web buyer with budget'],
    ['Ai nhận làm bot game cho Discord không? DM mình.', 'VN Discord game bot buyer'],
    ['Cần tool auto game, ai code được ib.', 'VN game tool buyer'],
    ['Cần bot Discord game, gấp lắm.', 'VN Discord game bot buyer urgent'],
    ['Cần người code tool YouTube, crawl data YouTube, ib báo giá.', 'VN YouTube tool buyer'],
    ['Cần automation YouTube, cần gấp tuần này.', 'VN YouTube automation buyer'],
    ['Tìm dev làm website game, có API rồi, inbox báo giá giúp mình.', 'VN game website buyer with API'],
    ['Need someone to build a gaming website. DM me with quote.', 'EN game website buyer'],
    ['Looking for a developer for a Discord game bot. Urgent.', 'EN Discord game bot buyer'],
    ['Need a YouTube automation tool built. Budget $500.', 'EN YouTube automation buyer'],
    ['Need someone to fix my game website. ASAP.', 'EN game website fix buyer'],
  ];

  for (const [text, label] of POSITIVE_FIXTURES) {
    it(`scores HOT/REVIEW for: ${label}`, () => {
      const result = score(text, NOW);
      expect(result.suppressed).toBe(false);
      expect(['HOT', 'REVIEW', 'CRITICAL']).toContain(result.band);
      expect(result.relevanceScore).toBeGreaterThanOrEqual(55);
    });
  }
});

describe('Live Lead Corpus — NEGATIVE job-seeker (game/YouTube)', () => {
  const NEGATIVE_JOB_SEEKER: Array<[string, string]> = [
    ['Em đang tìm job dev game, portfolio game của em ở bio.', 'VN game job seeker'],
    ['Mình đang tìm việc game developer. Open to work.', 'EN game job seeker'],
    ['Portfolio game của em: github.com/xxx. Nhận làm game.', 'VN game portfolio self-promo'],
    ['Mình đang học làm web game, cần người hướng dẫn.', 'VN game learner (may be education)'],
  ];

  for (const [text, label] of NEGATIVE_JOB_SEEKER) {
    it(`suppresses or caps: ${label}`, () => {
      const result = score(text);
      // Must NOT be HOT
      expect(result.band).not.toBe('HOT');
      expect(result.band).not.toBe('CRITICAL');
    });
  }
});

describe('Live Lead Corpus — NEGATIVE education (game/YouTube)', () => {
  const NEGATIVE_EDUCATION: Array<[string, string]> = [
    ['Khóa học làm game từ A-Z. Học dev game miễn phí.', 'VN game course'],
    ['Tutorial tạo Discord bot cho người mới. Miễn phí.', 'VN Discord bot tutorial'],
    ['Source code game miễn phí, tải về học hỏi.', 'VN free game source'],
    ['Mình đang học làm web game, cần người hướng dẫn.', 'VN learning web game'],
    ['Khóa học YouTube automation miễn phí. Đăng ký ngay.', 'VN YouTube course'],
    ['Tutorial YouTube: cách crawl data YouTube bằng Python.', 'VN YouTube tutorial'],
  ];

  for (const [text, label] of NEGATIVE_EDUCATION) {
    it(`suppresses education: ${label}`, () => {
      const result = score(text);
      expect(result.suppressed).toBe(true);
      expect(result.band).toBe('STORE_ONLY');
    });
  }
});

describe('Live Lead Corpus — spam suppression', () => {
  it('pure self-promo without buyer context does not reach HOT/CRITICAL', () => {
    const result = score('Nhận làm web game giá rẻ. Nhận code game. IB em.');
    // Key guarantee: pure self-promotion should not trigger high-priority alerts.
    expect(result.band).not.toBe('HOT');
    expect(result.band).not.toBe('CRITICAL');
  });
});

describe('Live Lead Corpus — duplicate idempotency at scoring level', () => {
  it('same text produces same score (deterministic)', () => {
    const text = 'Cần dev làm web game gấp, budget 5tr, ib mình.';
    const r1 = score(text, NOW);
    const r2 = score(text, NOW);
    expect(r1.total).toBe(r2.total);
    expect(r1.band).toBe(r2.band);
    expect(r1.categories).toEqual(r2.categories);
  });
});
