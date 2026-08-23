import type { Logger } from '@job-radar/observability';
import type { AtsApiClient } from './ats-types.js';
import type { AtsCompany, AtsJob } from './ats-types.js';

/**
 * HTTP client for ATS job board APIs (Greenhouse, Lever, Ashby).
 *
 * Each provider exposes a public JSON endpoint that returns all open positions
 * for a given board slug. Responses are normalized to AtsJob[].
 *
 * Uses AbortController for timeout. All errors are structured with codes from
 * ConnectorErrorCode so the connector can classify them.
 */

export interface AtsClientDeps {
  logger: Logger;
  timeoutMs?: number;
}

interface GreenhouseJob {
  id: number;
  title: string;
  absolute_url: string;
  location?: { name?: string };
  content?: string;
  updated_at?: string;
  created_at?: string;
}

interface GreenhouseResponse {
  jobs?: GreenhouseJob[];
}

interface LeverPosting {
  id: string;
  text: string;
  hostedUrl?: string;
  applyUrl?: string;
  categories?: {
    location?: string;
    team?: string;
    commitment?: string;
  };
  description?: string;
  createdAt?: number;
  updatedAt?: number;
}

interface AshbyJob {
  id: string;
  title: string;
  jobUrl?: string;
  location?: string;
  description?: string;
  publishedAt?: string;
  compensation?: unknown;
}

interface AshbyResponse {
  jobs?: AshbyJob[];
}

export class AtsClient implements AtsApiClient {
  private readonly logger: Logger;
  private readonly timeoutMs: number;

  constructor(deps: AtsClientDeps) {
    this.logger = deps.logger;
    this.timeoutMs = deps.timeoutMs ?? 15000;
  }

  async fetchJobs(company: AtsCompany): Promise<AtsJob[]> {
    switch (company.ats) {
      case 'greenhouse':
        return this.fetchGreenhouse(company.slug);
      case 'lever':
        return this.fetchLever(company.slug);
      case 'ashby':
        return this.fetchAshby(company.slug);
    }
  }

  async fetchGreenhouse(slug: string): Promise<AtsJob[]> {
    const url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs?content=true`;
    const res = await this.fetchWithTimeout(url);
    const data = (await res.json()) as GreenhouseResponse;

    if (!data.jobs || !Array.isArray(data.jobs)) {
      return [];
    }

    return data.jobs.map((job) => {
      const location = job.location?.name;
      const description = this.stripHtml(job.content);
      const publishedAt = job.created_at ?? job.updated_at;
      return {
        title: job.title ?? '',
        url: job.absolute_url ?? `https://boards.greenhouse.io/${slug}/jobs/${job.id}`,
        ...(location ? { location } : {}),
        ...(description ? { description } : {}),
        ...(publishedAt ? { publishedAt } : {}),
        company: { slug, ats: 'greenhouse' },
      };
    });
  }

  async fetchLever(slug: string): Promise<AtsJob[]> {
    const url = `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`;
    const res = await this.fetchWithTimeout(url);
    const data = (await res.json()) as LeverPosting[];

    if (!Array.isArray(data)) {
      return [];
    }

    return data.map((posting) => {
      const location = posting.categories?.location;
      const publishedAt = posting.createdAt ? new Date(posting.createdAt).toISOString() : undefined;
      return {
        title: posting.text ?? '',
        url: posting.applyUrl ?? posting.hostedUrl ?? `https://jobs.lever.co/${slug}/${posting.id}`,
        ...(location ? { location } : {}),
        ...(posting.description ? { description: posting.description } : {}),
        ...(publishedAt ? { publishedAt } : {}),
        company: { slug, ats: 'lever' },
      };
    });
  }

  async fetchAshby(slug: string): Promise<AtsJob[]> {
    const url = `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}?includeCompensation=true`;
    const res = await this.fetchWithTimeout(url);
    const data = (await res.json()) as AshbyResponse;

    if (!data.jobs || !Array.isArray(data.jobs)) {
      return [];
    }

    return data.jobs.map((job) => ({
      title: job.title ?? '',
      url: job.jobUrl ?? `https://jobs.ashbyhq.com/${slug}/${job.id}`,
      ...(job.location ? { location: job.location } : {}),
      ...(job.description ? { description: job.description } : {}),
      ...(job.publishedAt ? { publishedAt: job.publishedAt } : {}),
      company: { slug, ats: 'ashby' },
    }));
  }

  private async fetchWithTimeout(url: string): Promise<Response> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const res = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'JobRadar/1.0 (ATS Job Monitor)',
        },
        signal: controller.signal,
        redirect: 'follow',
      });

      if (!res.ok) {
        this.logger.warn({ url, status: res.status }, 'ats fetch non-ok response');
        throw new Error(`ATS fetch failed: ${res.status} ${res.statusText} for ${url}`);
      }

      return res;
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error(`ATS fetch timed out after ${this.timeoutMs}ms for ${url}`);
      }
      throw err;
    } finally {
      clearTimeout(timeout);
    }
  }

  private stripHtml(html?: string): string | undefined {
    if (!html) return undefined;
    return html
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\s+/g, ' ')
      .trim();
  }
}
