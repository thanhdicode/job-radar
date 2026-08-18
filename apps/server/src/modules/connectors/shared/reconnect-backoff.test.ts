import { describe, it, expect } from 'vitest';
import { computeBackoff, sleep } from './reconnect-backoff.js';

describe('reconnect-backoff', () => {
  it('returns zero delay for attempt 0', () => {
    const { delayMs } = computeBackoff(0, { baseMs: 1000, maxMs: 300000 });
    expect(delayMs).toBe(0);
  });

  it('scales exponentially within bounds', () => {
    const ceiling = 1000 * 2 ** 3;
    const { delayMs } = computeBackoff(3, { baseMs: 1000, maxMs: 300000 });
    expect(delayMs).toBeGreaterThanOrEqual(0);
    expect(delayMs).toBeLessThanOrEqual(ceiling);
  });

  it('caps at maxMs', () => {
    const { delayMs } = computeBackoff(100, { baseMs: 1000, maxMs: 300000 });
    expect(delayMs).toBeLessThanOrEqual(300000);
  });

  it('respects abort signal during sleep', async () => {
    const controller = new AbortController();
    controller.abort();
    const start = Date.now();
    await sleep(5000, controller.signal);
    expect(Date.now() - start).toBeLessThan(100);
  });
});
