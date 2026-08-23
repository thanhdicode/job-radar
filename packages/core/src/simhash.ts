/**
 * Simhash fingerprint computation for near-duplicate detection.
 *
 * Reference: Moses Charikar, "Similarity Estimation Techniques from Rounding
 * Algorithms" (STOC 2002). Implementation uses a weight-vector approach over
 * 64-bit token hashes.
 */

const FNV_OFFSET_BASIS = 0xcbf29ce484222325n;
const FNV_PRIME = 0x100000001b3n;
const MASK_64 = 0xffffffffffffffffn;

/**
 * Simple 64-bit FNV-1a hash (non-cryptographic). Produces a well-distributed
 * 64-bit digest for a given token without pulling in Node's crypto module.
 */
function fnv1a64(input: string): bigint {
  let hash = FNV_OFFSET_BASIS;
  for (let i = 0; i < input.length; i++) {
    hash ^= BigInt(input.charCodeAt(i));
    hash = (hash * FNV_PRIME) & MASK_64;
  }
  return hash;
}

/**
 * Tokenize text: lowercase, strip punctuation, split on whitespace.
 * Unicode-aware so Vietnamese diacritics survive.
 */
function tokenize(text: string): string[] {
  const lower = text.toLowerCase();
  const noPunct = lower.replace(/[^\p{L}\p{N}\s]/gu, ' ');
  return noPunct.split(/\s+/).filter((t) => t.length > 0);
}

/**
 * Compute a 64-bit Simhash fingerprint for the given text.
 *
 * Algorithm:
 *   1. Tokenize the input.
 *   2. For each token, compute a 64-bit hash.
 *   3. Maintain a 64-element weight vector: +1 for each set bit, -1 for each
 *      unset bit, summed across all tokens.
 *   4. Final bit i = 1 if weight[i] >= 0, else 0.
 */
export function simhash(text: string): bigint {
  const tokens = tokenize(text);
  const vector = new Array(64).fill(0);

  for (const token of tokens) {
    const hash = fnv1a64(token);
    for (let i = 0; i < 64; i++) {
      const bit = (hash >> BigInt(i)) & 1n;
      vector[i] += bit === 1n ? 1 : -1;
    }
  }

  let fingerprint = 0n;
  for (let i = 0; i < 64; i++) {
    if (vector[i] >= 0) {
      fingerprint |= 1n << BigInt(i);
    }
  }

  return fingerprint;
}

/**
 * Hamming distance between two fingerprints: the number of bit positions at
 * which the two 64-bit values differ.
 */
export function hammingDistance(a: bigint, b: bigint): number {
  let xor = a ^ b;
  let count = 0;
  while (xor !== 0n) {
    count += Number(xor & 1n);
    xor >>= 1n;
  }
  return count;
}

/**
 * Return true if two fingerprints are near-duplicates, i.e. their Hamming
 * distance is at most `threshold` (default 3).
 */
export function isNearDuplicate(a: bigint, b: bigint, threshold = 3): boolean {
  return hammingDistance(a, b) <= threshold;
}
