import type { RawOpportunityEvent } from '@job-radar/contracts';
import type { AtsJob } from './ats-types.js';

/**
 * Maps normalized ATS jobs into the canonical RawOpportunityEvent.
 *
 * Pure mapping — no scoring, persistence, or notification. The core pipeline
 * handles those concerns via processOpportunity.
 */

export const ATS_PARSER_VERSION = 'ats-v1.0.0';

/** Matches the seeded ATS source row (migration 022). */
export const ATS_SOURCE_ID = '00000000-0000-0000-0000-000000000041';

export function mapAtsJobToRawEvent(job: AtsJob, company: AtsJob['company']): RawOpportunityEvent {
  const textOriginal = [job.title, job.description].filter(Boolean).join('\n\n');
  const sourceEventId = `${company.ats}:${company.slug}:${job.url}`;

  return {
    schemaVersion: 1,
    connectorType: 'ats',
    sourceId: ATS_SOURCE_ID,
    sourceEventId,
    ...(job.publishedAt ? { sourcePublishedAt: job.publishedAt } : {}),
    connectorReceivedAt: new Date().toISOString(),
    author: {
      platformId: company.slug,
      ...(company.name ? { displayName: company.name } : {}),
    },
    community: {
      platformId: company.slug,
      name: company.name ?? company.slug,
      kind: 'unknown',
    },
    content: {
      textOriginal,
      ...(job.title ? { title: job.title } : {}),
      ...(job.url ? { canonicalUrl: job.url } : {}),
      openAction: job.url ? { kind: 'url', url: job.url } : { kind: 'none', reasonCode: 'no_link' },
    },
    platform: {
      rawType: company.ats,
      queryTags: ['ats', company.ats],
      parserVersion: ATS_PARSER_VERSION,
    },
    rawPayload: {
      ats: company.ats,
      slug: company.slug,
      ...(job.location ? { location: job.location } : {}),
      ...(job.publishedAt ? { publishedAt: job.publishedAt } : {}),
    },
  };
}
