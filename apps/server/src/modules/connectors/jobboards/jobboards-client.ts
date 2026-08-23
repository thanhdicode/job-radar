import type { Logger } from '@job-radar/observability';
import type { JobBoardPost, JobBoardApiClient, JobBoardSource } from './jobboards-types.js';
import {
  remotiveResponseSchema,
  remoteokResponseSchema,
  hnResponseSchema,
  jobicyResponseSchema,
  himalayasResponseSchema,
  museResponseSchema,
  workingNomadsResponseSchema,
  srResponseSchema,
  workableAccountSchema,
  landingJobsResponseSchema,
  mcfResponseSchema,
} from './jobboards-schemas.js';

/**
 * HTTP client for public job board APIs.
 *
 * All three providers expose documented, key-free public endpoints:
 *  - Remotive:    https://remotive.com/api/remote-jobs
 *  - RemoteOK:    https://remoteok.com/api
 *  - HackerNews:  https://hn.algolia.com/api/v1/search_by_date (Algolia public API)
 *
 * Responses are size-limited and validated with Zod before mapping. Uses
 * AbortController for bounded timeouts.
 */

export interface JobBoardsClientDeps {
  logger: Logger;
  timeoutMs?: number;
}

/** Response body hard limit: 2 MB. */
const MAX_BODY_BYTES = 2_097_152;

const USER_AGENT = 'JobRadar/1.0 (Public Job Board Monitor; +https://github.com/job-radar/job-radar)';

export class JobBoardsClient implements JobBoardApiClient {
  private readonly logger: Logger;
  private readonly timeoutMs: number;

  constructor(deps: JobBoardsClientDeps) {
    this.logger = deps.logger;
    this.timeoutMs = deps.timeoutMs ?? 15000;
  }

  async fetchPosts(source: JobBoardSource): Promise<JobBoardPost[]> {
    switch (source.provider) {
      case 'remotive':
        return this.fetchRemotive(source);
      case 'remoteok':
        return this.fetchRemoteOk(source);
      case 'hackernews':
        return this.fetchHackerNews(source);
      case 'jobicy':
        return this.fetchJobicy(source);
      case 'himalayas':
        return this.fetchHimalayas(source);
      case 'themuse':
        return this.fetchTheMuse(source);
      case 'workingnomads':
        return this.fetchWorkingNomads(source);
      case 'smartrecruiters':
        return this.fetchSmartRecruiters(source);
      case 'workable':
        return this.fetchWorkable(source);
      case 'landingjobs':
        return this.fetchLandingJobs(source);
      case 'mycareersfuture':
        return this.fetchMyCareersFuture(source);
    }
  }

  private async fetchJobicy(source: JobBoardSource): Promise<JobBoardPost[]> {
    const url = 'https://jobicy.com/api/v2/remote-jobs?count=50';
    const body = await this.fetchJson(url);
    const parsed = jobicyResponseSchema.safeParse(body);
    if (!parsed.success) {
      throw new Error(`jobicy response schema mismatch: ${summarizeZodError(parsed.error.message)}`);
    }
    return parsed.data.jobs.map((job) => ({
      provider: 'jobicy' as const,
      externalId: job.id,
      title: job.jobTitle ?? '(untitled)',
      url: job.url,
      ...(job.companyName ? { company: job.companyName } : {}),
      ...(job.jobGeo ? { location: job.jobGeo } : {}),
      ...(job.pubDate ? { publishedAt: normalizeIso(job.pubDate) } : {}),
      tags: [...(job.jobIndustry ?? []).slice(0, 3), ...(job.jobType ?? []).slice(0, 2)],
      source,
    }));
  }

  private async fetchHimalayas(source: JobBoardSource): Promise<JobBoardPost[]> {
    const url = 'https://himalayas.app/jobs/api?limit=50';
    const body = await this.fetchJson(url);
    const parsed = himalayasResponseSchema.safeParse(body);
    if (!parsed.success) {
      throw new Error(`himalayas response schema mismatch: ${summarizeZodError(parsed.error.message)}`);
    }
    const posts: JobBoardPost[] = [];
    for (const job of parsed.data.jobs) {
      if (!job.applicationLink || !job.title) continue;
      posts.push({
        provider: 'himalayas',
        externalId: job.guid ?? Buffer.from(job.applicationLink).toString('base64url').slice(0, 40),
        title: job.title,
        url: job.applicationLink,
        ...(job.companyName ? { company: job.companyName } : {}),
        ...(job.locationRestrictions && job.locationRestrictions.length > 0
          ? { location: job.locationRestrictions.join(', ') }
          : {}),
        ...(job.excerpt ? { description: stripHtml(job.excerpt).slice(0, 4000) } : {}),
        ...(job.pubDate !== undefined ? { publishedAt: normalizeIso(himalayasDate(job.pubDate)) } : {}),
        tags: job.employmentType ? [job.employmentType] : [],
        source,
      });
    }
    return posts;
  }

  private async fetchTheMuse(source: JobBoardSource): Promise<JobBoardPost[]> {
    const url = 'https://www.themuse.com/api/public/jobs?page=1';
    const body = await this.fetchJson(url);
    const parsed = museResponseSchema.safeParse(body);
    if (!parsed.success) {
      throw new Error(`themuse response schema mismatch: ${summarizeZodError(parsed.error.message)}`);
    }
    const posts: JobBoardPost[] = [];
    for (const job of parsed.data.results) {
      const landing = job.refs.landing_page;
      if (!landing) continue;
      posts.push({
        provider: 'themuse',
        externalId: job.id,
        title: job.name ?? '(untitled)',
        url: landing,
        ...(job.locations.length > 0 ? { location: job.locations.join(', ') } : {}),
        ...(job.contents ? { description: stripHtml(job.contents).slice(0, 6000) } : {}),
        ...(job.publication_date ? { publishedAt: normalizeIso(job.publication_date) } : {}),
        tags: [...job.categories.slice(0, 4), ...job.levels.slice(0, 2)],
        source,
      });
    }
    return posts;
  }

  private async fetchWorkingNomads(source: JobBoardSource): Promise<JobBoardPost[]> {
    const url = 'https://www.workingnomads.com/api/exposed_jobs/';
    const body = await this.fetchJson(url);
    const parsed = workingNomadsResponseSchema.safeParse(body);
    if (!parsed.success) {
      throw new Error(`workingnomads response schema mismatch: ${summarizeZodError(parsed.error.message)}`);
    }
    const posts: JobBoardPost[] = [];
    for (const job of parsed.data) {
      if (!job.url || !job.title) continue;
      posts.push({
        provider: 'workingnomads',
        externalId: job.id ?? Buffer.from(job.url).toString('base64url').slice(0, 40),
        title: job.title,
        url: job.url,
        ...(job.company_name ? { company: job.company_name } : {}),
        ...(job.location ? { location: job.location } : {}),
        ...(job.description ? { description: stripHtml(job.description).slice(0, 6000) } : {}),
        ...(job.pub_date ? { publishedAt: normalizeIso(job.pub_date) } : {}),
        tags: job.category_name ? [job.category_name] : [],
        source,
      });
    }
    return posts;
  }

  private async fetchSmartRecruiters(source: JobBoardSource): Promise<JobBoardPost[]> {
    if (!source.company) {
      throw new Error('smartrecruiters source requires a "company" identifier');
    }
    const company = encodeURIComponent(source.company);
    const url = `https://api.smartrecruiters.com/v1/companies/${company}/postings?limit=50`;
    const body = await this.fetchJson(url);
    const parsed = srResponseSchema.safeParse(body);
    if (!parsed.success) {
      throw new Error(`smartrecruiters response schema mismatch: ${summarizeZodError(parsed.error.message)}`);
    }
    return parsed.data.content.map((posting) => ({
      provider: 'smartrecruiters' as const,
      externalId: posting.id,
      title: posting.name ?? '(untitled)',
      // Public deep link: https://jobs.smartrecruiters.com/{company}/{id}
      url: `https://jobs.smartrecruiters.com/${company}/${posting.id}`,
      ...(posting.location?.city
        ? { location: `${posting.location.city}${posting.location.country ? `, ${posting.location.country}` : ''}` }
        : {}),
      ...(posting.releasedDate ? { publishedAt: normalizeIso(posting.releasedDate) } : {}),
      tags: posting.location?.remote ? ['remote'] : [],
      source,
    }));
  }

  private async fetchWorkable(source: JobBoardSource): Promise<JobBoardPost[]> {
    if (!source.company) {
      throw new Error('workable source requires a "company" account name');
    }
    const account = encodeURIComponent(source.company);
    const url = `https://apply.workable.com/api/v1/widget/accounts/${account}?details=false`;
    const body = await this.fetchJson(url);
    const parsed = workableAccountSchema.safeParse(body);
    if (!parsed.success) {
      throw new Error(`workable response schema mismatch: ${summarizeZodError(parsed.error.message)}`);
    }
    const posts: JobBoardPost[] = [];
    for (const job of parsed.data.jobs) {
      if (!job.shortlink || !job.title) continue;
      posts.push({
        provider: 'workable',
        externalId: job.code ?? Buffer.from(job.shortlink).toString('base64url').slice(0, 40),
        title: job.title,
        url: job.shortlink,
        ...(job.city ? { location: `${job.city}${job.country ? `, ${job.country}` : ''}` } : {}),
        ...(job.published_on ? { publishedAt: normalizeIso(job.published_on) } : {}),
        tags: job.department ? [job.department] : [],
        source,
      });
    }
    return posts;
  }

  private async fetchLandingJobs(source: JobBoardSource): Promise<JobBoardPost[]> {
    const url = 'https://landing.jobs/api/v1/jobs?page=1';
    const body = await this.fetchJson(url);
    const parsed = landingJobsResponseSchema.safeParse(body);
    if (!parsed.success) {
      throw new Error(`landingjobs response schema mismatch: ${summarizeZodError(parsed.error.message)}`);
    }
    const posts: JobBoardPost[] = [];
    for (const offer of parsed.data) {
      if (!offer.url || !offer.title) continue;
      posts.push({
        provider: 'landingjobs',
        externalId: offer.id,
        title: offer.title,
        url: offer.url,
        ...(offer.locations && offer.locations.length > 0
          ? { location: offer.locations.filter((l): l is string => typeof l === 'string').join(' | ') }
          : {}),
        ...(offer.role_description ? { description: stripHtml(offer.role_description).slice(0, 6000) } : {}),
        ...(offer.published_at ? { publishedAt: normalizeIso(offer.published_at) } : {}),
        tags: [...(offer.tags ?? []).slice(0, 5), ...(offer.remote ? ['remote'] : [])],
        source,
      });
    }
    return posts;
  }

  private async fetchMyCareersFuture(source: JobBoardSource): Promise<JobBoardPost[]> {
    const term = source.mcfSearch?.trim() || 'developer';
    const body = await this.postJson('https://api.mycareersfuture.gov.sg/v2/search', {
      limit: 20,
      page: 0,
      search: term,
    });
    const parsed = mcfResponseSchema.safeParse(body);
    if (!parsed.success) {
      throw new Error(`mycareersfuture response schema mismatch: ${summarizeZodError(parsed.error.message)}`);
    }
    const posts: JobBoardPost[] = [];
    for (const result of parsed.data.results) {
      const detailUrl = result.metadata?.jobDetailsUrl;
      if (!detailUrl || !result.title) continue;
      const companyName =
        result.postedCompany === undefined || result.postedCompany === null
          ? undefined
          : typeof result.postedCompany === 'string'
            ? result.postedCompany
            : (result.postedCompany.name ?? undefined);
      posts.push({
        provider: 'mycareersfuture',
        // Derive stable id from the canonical details URL slug.
        externalId: Buffer.from(detailUrl).toString('base64url').slice(0, 40),
        title: result.title,
        url: detailUrl,
        ...(companyName !== undefined ? { company: companyName } : {}),
        ...(result.metadata?.newPostingDate ? { publishedAt: normalizeIso(result.metadata.newPostingDate) } : {}),
        tags: [...(result.categories ?? []).slice(0, 3), ...(result.employmentTypes ?? []).slice(0, 2)],
        source,
      });
    }
    return posts;
  }

  private async postJson(url: string, payload: unknown): Promise<unknown> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': USER_AGENT,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!res.ok) {
        throw new Error(`POST failed: ${res.status} ${res.statusText} for ${url}`);
      }
      const text = await res.text();
      if (text.length > MAX_BODY_BYTES) {
        throw new Error(`Response exceeds ${MAX_BODY_BYTES} bytes: ${url}`);
      }
      return JSON.parse(text) as unknown;
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error(`POST timed out after ${this.timeoutMs}ms for ${url}`);
      }
      throw err;
    } finally {
      clearTimeout(timeout);
    }
  }

  private async fetchRemotive(source: JobBoardSource): Promise<JobBoardPost[]> {
    const url = 'https://remotive.com/api/remote-jobs?limit=50';
    const body = await this.fetchJson(url);
    const parsed = remotiveResponseSchema.safeParse(body);
    if (!parsed.success) {
      throw new Error(`remotive response schema mismatch: ${summarizeZodError(parsed.error.message)}`);
    }
    const posts: JobBoardPost[] = [];
    for (const job of parsed.data.jobs) {
      const tags = job.tags ?? (job.category ? [job.category] : []);
      posts.push({
        provider: 'remotive',
        externalId: job.id,
        title: job.title,
        url: job.url,
        ...(job.company_name ? { company: job.company_name } : {}),
        ...(job.candidate_required_location ? { location: job.candidate_required_location } : {}),
        ...(job.description ? { description: stripHtml(job.description).slice(0, 8000) } : {}),
        ...(job.publication_date ? { publishedAt: normalizeIso(job.publication_date) } : {}),
        tags,
        source,
      });
    }
    return posts;
  }

  private async fetchRemoteOk(source: JobBoardSource): Promise<JobBoardPost[]> {
    const url = 'https://remoteok.com/api';
    const body = await this.fetchJson(url);
    const parsed = remoteokResponseSchema.safeParse(body);
    if (!parsed.success) {
      throw new Error(`remoteok response schema mismatch: ${summarizeZodError(parsed.error.message)}`);
    }
    const posts: JobBoardPost[] = [];
    for (const job of parsed.data) {
      // First array element is RemoteOK's legal notice object — skip entries
      // without any usable identity field.
      const externalId = job.id ?? job.slug;
      const title = job.position;
      if (!externalId || !title) continue;

      const jobUrl = job.url ?? job.apply_url ?? (job.slug ? `https://remoteok.com/remote-jobs/${job.slug}` : undefined);
      if (!jobUrl) continue;

      posts.push({
        provider: 'remoteok',
        externalId,
        title,
        url: jobUrl,
        ...(job.company ? { company: job.company } : {}),
        ...(job.location ? { location: job.location } : {}),
        ...(job.description ? { description: stripHtml(job.description).slice(0, 8000) } : {}),
        ...(job.date ? { publishedAt: normalizeIso(job.date) } : {}),
        tags: job.tags ?? [],
        source,
      });
    }
    return posts;
  }

  private async fetchHackerNews(source: JobBoardSource): Promise<JobBoardPost[]> {
    const query = source.query?.trim() || 'who is hiring OR looking for a developer OR freelance';
    const url =
      'https://hn.algolia.com/api/v1/search_by_date?tags=story' +
      `&query=${encodeURIComponent(query)}&hitsPerPage=50`;
    const body = await this.fetchJson(url);
    const parsed = hnResponseSchema.safeParse(body);
    if (!parsed.success) {
      throw new Error(`hackernews response schema mismatch: ${summarizeZodError(parsed.error.message)}`);
    }
    const posts: JobBoardPost[] = [];
    for (const hit of parsed.data.hits) {
      const text = hit.comment_text ?? hit.story_text ?? '';
      const title = hit.title ?? hit.story_title;
      if (!title && !text) continue;

      const hnUrl = hit.url ?? `https://news.ycombinator.com/item?id=${hit.objectID}`;
      posts.push({
        provider: 'hackernews',
        externalId: hit.objectID,
        title: title ?? '(untitled)',
        url: hnUrl,
        ...(hit.author ? { company: hit.author } : {}),
        ...(text ? { description: stripHtml(text).slice(0, 8000) } : {}),
        publishedAt: normalizeIso(hit.created_at),
        tags: ['hackernews'],
        source,
      });
    }
    return posts;
  }

  private async fetchJson(url: string): Promise<unknown> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const res = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': USER_AGENT,
        },
        signal: controller.signal,
        redirect: 'follow',
      });

      if (res.status === 429) {
        throw new Error(`Job board rate limited (429): ${url}`);
      }
      if (!res.ok) {
        throw new Error(`Job board fetch failed: ${res.status} ${res.statusText} for ${url}`);
      }

      const contentLength = res.headers.get('content-length');
      if (contentLength && Number.parseInt(contentLength, 10) > MAX_BODY_BYTES) {
        throw new Error(`Job board response exceeds ${MAX_BODY_BYTES} bytes: ${url}`);
      }

      const text = await res.text();
      if (text.length > MAX_BODY_BYTES) {
        throw new Error(`Job board response exceeds ${MAX_BODY_BYTES} bytes: ${url}`);
      }

      try {
        return JSON.parse(text) as unknown;
      } catch {
        throw new Error(`Job board returned invalid JSON: ${url}`);
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error(`Job board fetch timed out after ${this.timeoutMs}ms for ${url}`);
      }
      this.logger.debug({ url }, 'jobboards fetch failed');
      throw err;
    } finally {
      clearTimeout(timeout);
    }
  }
}

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/#\s/g, '#')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeIso(dateStr: string): string {
  const d = new Date(dateStr);
  return Number.isNaN(d.getTime()) ? dateStr : d.toISOString();
}

/** Himalayas pubDate is a unix timestamp (seconds); strings pass through. */
function himalayasDate(v: number | string): string {
  return typeof v === 'number' ? new Date(v * 1000).toISOString() : v;
}

function summarizeZodError(message: string): string {
  return message.length > 300 ? `${message.slice(0, 300)}…` : message;
}
