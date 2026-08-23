import { simhash, hammingDistance } from './simhash.js';

export interface NearDedupMetrics {
  totalFingerprints: number;
  nearDupsFound: number;
  nearDupsPruned: number;
}

interface FingerprintEntry {
  fingerprint: bigint;
  addedAt: number;
}

const DEFAULT_THRESHOLD = 3;
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const DEFAULT_MAX_SIZE = 100_000;

export interface NearDedupOptions {
  /** Hamming distance threshold for near-duplicate detection. Default 3. */
  threshold?: number;
  /** Time-to-live in milliseconds for stored fingerprints. Default 24h. */
  ttlMs?: number;
  /** Maximum number of fingerprints kept in memory. Default 100,000. */
  maxSize?: number;
  /** Injectable clock for testing. Defaults to Date.now. */
  now?: () => number;
}

/**
 * In-memory near-duplicate engine backed by Simhash fingerprints.
 *
 * Fingerprints are stored in insertion order (Map). On insert we check all
 * existing fingerprints within the Hamming distance threshold. Entries older
 * than `ttlMs` are pruned lazily, and when `maxSize` is exceeded the oldest
 * entries are evicted (LRU via insertion order).
 */
export class NearDedupEngine {
  private readonly threshold: number;
  private readonly ttlMs: number;
  private readonly maxSize: number;
  private readonly now: () => number;

  private readonly fingerprints = new Map<bigint, FingerprintEntry>();
  private nearDupsFound = 0;
  private nearDupsPruned = 0;

  constructor(options: NearDedupOptions = {}) {
    this.threshold = options.threshold ?? DEFAULT_THRESHOLD;
    this.ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
    this.maxSize = options.maxSize ?? DEFAULT_MAX_SIZE;
    this.now = options.now ?? Date.now;
  }

  /**
   * Add a fingerprint to the engine.
   *
   * @returns true if a near-duplicate already exists within the Hamming
   *          distance threshold (the new fingerprint is NOT stored);
   *          false if the fingerprint is novel and was stored.
   */
  add(fingerprint: bigint): boolean {
    this.pruneExpired();

    for (const entry of this.fingerprints.values()) {
      if (hammingDistance(fingerprint, entry.fingerprint) <= this.threshold) {
        this.nearDupsFound++;
        return true;
      }
    }

    // Avoid storing exact duplicates of an already-tracked fingerprint.
    if (!this.fingerprints.has(fingerprint)) {
      this.fingerprints.set(fingerprint, { fingerprint, addedAt: this.now() });
      this.evictIfNeeded();
    }

    return false;
  }

  /**
   * Convenience helper: compute the Simhash of `text` and add it in one call.
   */
  addText(text: string): boolean {
    return this.add(simhash(text));
  }

  /**
   * Return the current metrics.
   */
  getMetrics(): NearDedupMetrics {
    return {
      totalFingerprints: this.fingerprints.size,
      nearDupsFound: this.nearDupsFound,
      nearDupsPruned: this.nearDupsPruned,
    };
  }

  /** Remove entries older than the TTL. */
  private pruneExpired(): void {
    const cutoff = this.now() - this.ttlMs;
    for (const [key, entry] of this.fingerprints) {
      if (entry.addedAt < cutoff) {
        this.fingerprints.delete(key);
        this.nearDupsPruned++;
      }
    }
  }

  /** Evict oldest entries until size is within the max. */
  private evictIfNeeded(): void {
    while (this.fingerprints.size > this.maxSize) {
      const oldestKey = this.fingerprints.keys().next().value as bigint | undefined;
      if (oldestKey === undefined) break;
      this.fingerprints.delete(oldestKey);
    }
  }
}
