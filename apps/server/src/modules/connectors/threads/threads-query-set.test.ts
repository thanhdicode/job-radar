import { describe, it, expect } from 'vitest';
import { buildThreadsQuerySet, THREADS_QUERY_SET, findQueryById } from './threads-query-set.js';

describe('THREADS_QUERY_SET', () => {
  it('has a stable, non-empty set of queries', () => {
    expect(THREADS_QUERY_SET.length).toBeGreaterThan(0);
  });

  it('every query has a unique stable id', () => {
    const ids = THREADS_QUERY_SET.map((q) => q.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('every query has non-empty text and a language tag', () => {
    for (const q of THREADS_QUERY_SET) {
      expect(q.text.length).toBeGreaterThan(0);
      expect(['vi', 'en']).toContain(q.language);
    }
  });

  it('includes the required Vietnamese buyer-intent queries', () => {
    const texts = new Set(THREADS_QUERY_SET.filter((q) => q.language === 'vi').map((q) => q.text));
    const required = [
      'cần người làm website',
      'cần làm website',
      'tìm người làm web',
      'tìm dev',
      'cần dev',
      'tìm coder',
      'thuê dev',
      'thuê freelancer',
      'cần freelancer',
      'ai nhận làm web',
      'ai làm website',
      'bên nào làm website',
      'cần landing page',
      'làm landing page',
      'cần web bán hàng',
      'cần website công ty',
      'cần sửa website',
      'fix website',
      'web bị lỗi',
      'cần làm app',
      'tìm người làm app',
      'cần tool',
      'làm tool',
      'tool automation',
      'cần bot',
      'làm bot',
      'cần crawl data',
      'crawl dữ liệu',
      'cần automation',
      'tích hợp API',
      'outsource dev',
      'outsource website',
    ];
    for (const r of required) {
      expect(texts.has(r), `missing VI query: ${r}`).toBe(true);
    }
  });

  it('includes the required English opportunity queries', () => {
    const texts = new Set(THREADS_QUERY_SET.filter((q) => q.language === 'en').map((q) => q.text));
    const required = [
      'looking for web developer',
      'need a web developer',
      'looking for freelancer',
      'need a freelancer',
      'need a website',
      'looking for website developer',
      'need landing page',
      'looking for app developer',
      'need app developer',
      'looking for developer',
      'need developer',
      'need automation',
      'looking for automation developer',
      'need a bot',
      'looking for someone to build',
      'looking for someone to develop',
    ];
    for (const r of required) {
      expect(texts.has(r), `missing EN query: ${r}`).toBe(true);
    }
  });

  it('buildThreadsQuerySet returns a fresh copy with the same ids', () => {
    const a = buildThreadsQuerySet();
    const b = buildThreadsQuerySet();
    expect(a.map((q) => q.id)).toEqual(b.map((q) => q.id));
    expect(a).not.toBe(b);
  });

  it('findQueryById locates a query by id', () => {
    const q = findQueryById([...THREADS_QUERY_SET], 'q-vi-001');
    expect(q?.text).toBe('cần người làm website');
  });

  it('findQueryById returns undefined for unknown id', () => {
    expect(findQueryById([...THREADS_QUERY_SET], 'nope')).toBeUndefined();
  });
});
