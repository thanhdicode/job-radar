import type { RawOpportunityEvent } from '@job-radar/contracts';
import type { JobSpyJob } from './jobspy-client.js';

/**
 * Maps JobSpy sidecar rows into the canonical RawOpportunityEvent.
 * Pure mapping — scoring, persistence, notification happen in the core
 * pipeline via processOpportunity.
 */

export const JOBSPY_PARSER_VERSION = 'jobspy-v1.0.0';

/** Matches the seeded jobspy source row (migration 020). */
export const JOBSPY_SOURCE_ID = '00000000-0000-0000-0000-000000000040';

export function mapJobSpyJobToRawEvent(job: JobSpyJob, receivedAt: Date = new Date()): RawOpportunityEvent {
  const textParts: string[] = [job.title];
  if (job.company) textParts.push(`Company: ${job.company}`);
  if (job.location) textParts.push(`Location: ${job.location}`);
  if (job.is_remote) textParts.push('Remote');
  if (job.job_type) textParts.push(`Type: ${job.job_type}`);
  if (job.description) textParts.push(job.description);
  const textOriginal = textParts.join('\n\n').trim();

  // Deep-link contract: url points at the ORIGINAL post on the source board.
  const link = job.url ?? undefined;

  return {
    schemaVersion: 1,
    connectorType: 'jobspy',
    sourceId: JOBSPY_SOURCE_ID,
    sourceEventId: `jobspy:${job.external_id}`,
    ...(job.date_posted ? { sourcePublishedAt: normalizeIso(job.date_posted) } : {}),
    connectorReceivedAt: receivedAt.toISOString(),
    ...(job.company
      ? {
          author: {
            platformId: job.company,
            displayName: job.company,
          },
        }
      : {}),
    community: {
      platformId: `jobspy:${job.site}`,
      name: boardDisplayName(job.site),
      kind: 'feed',
    },
    content: {
      textOriginal,
      title: job.title,
      ...(link ? { canonicalUrl: link } : {}),
      openAction: link ? { kind: 'url', url: link } : { kind: 'none', reasonCode: 'no_link' },
    },
    platform: {
      rawType: job.site,
      queryTags: ['jobspy', job.site, ...(job.is_remote ? ['remote'] : [])].slice(0, 12),
      parserVersion: JOBSPY_PARSER_VERSION,
    },
    rawPayload: {
      site: job.site,
      externalId: job.external_id,
      ...(job.is_remote ? { isRemote: true } : {}),
    },
  };
}

function boardDisplayName(site: string): string {
  switch (site.toLowerCase()) {
    case 'indeed':
      return 'Indeed';
    case 'glassdoor':
      return 'Glassdoor';
    case 'zip_recruiter':
      return 'ZipRecruiter';
    case 'google':
      return 'Google Jobs';
    case 'bayt':
      return 'Bayt';
    case 'naukri':
      return 'Naukri';
    default:
      return site;
  }
}

function normalizeIso(dateStr: string): string {
  if (/^\d+$/.test(dateStr)) {
    const n = Number.parseInt(dateStr, 10);
    // unix seconds vs ms heuristic
    const d = new Date(n > 1e12 ? n : n * 1000);
    return Number.isNaN(d.getTime()) ? dateStr : d.toISOString();
  }
  const d = new Date(dateStr);
  return Number.isNaN(d.getTime()) ? dateStr : d.toISOString();
}
