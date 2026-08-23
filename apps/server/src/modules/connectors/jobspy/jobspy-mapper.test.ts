import { describe, it, expect } from 'vitest';
import { mapJobSpyJobToRawEvent } from './jobspy-mapper.js';
import { jobspyResponseSchema } from './jobspy-schemas.js';
import type { JobSpyJob } from './jobspy-client.js';

const FIXED_NOW = new Date('2026-01-15T10:00:00.000Z');

function makeJob(overrides: Partial<JobSpyJob> = {}): JobSpyJob {
  return {
    external_id: 'indeed:abc123',
    site: 'indeed',
    title: 'Freelance React Developer',
    company: 'Acme Corp',
    location: 'Remote — US',
    url: 'https://www.indeed.com/viewjob?jk=abc123',
    description: 'Looking for a contractor to build a dashboard. Budget negotiable.',
    job_type: 'Contractor',
    is_remote: true,
    date_posted: '2026-01-15T09:00:00.000Z',
    ...overrides,
  };
}

describe('jobspy-schemas', () => {
  it('validates the service envelope with partial errors', () => {
    const result = jobspyResponseSchema.safeParse({
      jobs: [makeJob()],
      errors: [{ term: 'bad query', error: 'blocked' }],
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.jobs).toHaveLength(1);
      expect(result.data.errors[0]!.term).toBe('bad query');
    }
  });

  it('rejects jobs without external_id or title', () => {
    const result = jobspyResponseSchema.safeParse({
      jobs: [{ site: 'indeed' }],
      errors: [],
    });
    expect(result.success).toBe(false);
  });

  it('rejects invalid job urls', () => {
    const result = jobspyResponseSchema.safeParse({
      jobs: [makeJob({ url: 'not-a-url' })],
      errors: [],
    });
    expect(result.success).toBe(false);
  });
});

describe('jobspy-mapper', () => {
  it('maps a full Indeed job with deep link', () => {
    const event = mapJobSpyJobToRawEvent(makeJob(), FIXED_NOW);
    expect(event.connectorType).toBe('jobspy');
    expect(event.sourceId).toBe('00000000-0000-0000-0000-000000000040');
    expect(event.sourceEventId).toBe('jobspy:indeed:abc123');
    expect(event.sourcePublishedAt).toBe('2026-01-15T09:00:00.000Z');
    expect(event.author?.displayName).toBe('Acme Corp');
    expect(event.community?.name).toBe('Indeed');
    expect(event.content.canonicalUrl).toBe('https://www.indeed.com/viewjob?jk=abc123');
    expect(event.content.openAction).toEqual({ kind: 'url', url: 'https://www.indeed.com/viewjob?jk=abc123' });
    expect(event.content.textOriginal).toContain('Remote');
    expect(event.platform.rawType).toBe('indeed');
  });

  it('maps board display names for all sites', () => {
    for (const [site, name] of [
      ['glassdoor', 'Glassdoor'],
      ['zip_recruiter', 'ZipRecruiter'],
      ['google', 'Google Jobs'],
      ['bayt', 'Bayt'],
      ['naukri', 'Naukri'],
    ] as const) {
      const event = mapJobSpyJobToRawEvent(makeJob({ site }), FIXED_NOW);
      expect(event.community?.name).toBe(name);
      expect(event.sourceEventId.startsWith(`jobspy:${site}`) || event.sourceEventId.startsWith('jobspy:indeed')).toBe(true);
    }
  });

  it('handles unix-seconds and unix-ms date formats', () => {
    const secs = mapJobSpyJobToRawEvent(makeJob({ date_posted: '1768471200' }), FIXED_NOW);
    expect(secs.sourcePublishedAt).toBe('2026-01-15T10:00:00.000Z');
    const ms = mapJobSpyJobToRawEvent(makeJob({ date_posted: '1768471200000' }), FIXED_NOW);
    expect(ms.sourcePublishedAt).toBe('2026-01-15T10:00:00.000Z');
  });

  it('falls back to no_link openAction when url missing', () => {
    const job = makeJob();
    delete (job as Partial<JobSpyJob>).url;
    const event = mapJobSpyJobToRawEvent(job, FIXED_NOW);
    expect(event.content.openAction).toEqual({ kind: 'none', reasonCode: 'no_link' });
    expect(event.content.canonicalUrl).toBeUndefined();
  });
});
