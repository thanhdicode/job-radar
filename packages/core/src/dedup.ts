import { createHash } from 'node:crypto';
import type { NormalizedObservation } from '@job-radar/contracts';

export interface DedupFingerprints {
  fingerprintExact: string;
  fingerprintNear: string;
}

export interface DedupEngine {
  computeFingerprints(textNormalized: string, canonicalUrl?: string): DedupFingerprints;
  isNearDuplicate(a: NormalizedObservation, b: NormalizedObservation): boolean;
}

export class ExactDedupEngine implements DedupEngine {
  computeFingerprints(textNormalized: string, canonicalUrl?: string): DedupFingerprints {
    const urlPart = canonicalUrl ?? '';
    const fingerprintExact = createHash('sha256')
      .update(`${textNormalized}|${urlPart}`)
      .digest('hex');
    const fingerprintNear = createHash('sha256').update(textNormalized).digest('hex');
    return { fingerprintExact, fingerprintNear };
  }

  isNearDuplicate(a: NormalizedObservation, b: NormalizedObservation): boolean {
    if (a.fingerprintExact === b.fingerprintExact) return true;
    return a.fingerprintNear === b.fingerprintNear;
  }
}
