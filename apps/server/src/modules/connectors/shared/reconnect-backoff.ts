/**
 * Shared bounded exponential-backoff utilities for streaming connectors.
 *
 * Uses full jitter and respects AbortSignal so shutdown is never blocked by a
 * reconnect timer.
 */

export interface BackoffOptions {
  baseMs: number;
  maxMs: number;
  jitter?: 'full' | 'none';
}

export function fullJitterDelay(attempt: number, baseMs: number, maxMs: number): number {
  if (attempt <= 0) return 0;
  const ceiling = Math.min(maxMs, baseMs * 2 ** attempt);
  return Math.min(maxMs, Math.floor(Math.random() * ceiling));
}

export function computeBackoff(
  attempt: number,
  opts: BackoffOptions,
): { delayMs: number; attempt: number } {
  if (attempt <= 0) return { delayMs: 0, attempt };
  const delayMs =
    opts.jitter === 'none'
      ? Math.min(opts.maxMs, opts.baseMs * 2 ** attempt)
      : fullJitterDelay(attempt, opts.baseMs, opts.maxMs);
  return { delayMs, attempt };
}

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
