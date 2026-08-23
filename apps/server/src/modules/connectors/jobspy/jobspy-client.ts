import type { z } from 'zod';
import type { Logger } from '@job-radar/observability';
import type { jobspyJobSchema } from './jobspy-schemas.js';
import { jobspyResponseSchema } from './jobspy-schemas.js';

/**
 * HTTP client for the JobSpy sidecar service (apps/jobspy-service).
 * The Node server PULLS results on a controlled schedule — the service is
 * stateless. Long timeouts: scraping multiple boards takes 10-60s.
 */

export interface JobSpyClientDeps {
  logger: Logger;
  serviceUrl: string;
  timeoutMs?: number;
}

export interface JobSpySearchSpec {
  term: string;
  location?: string;
  country_indeed?: string;
  sites: string[];
  results_wanted?: number;
  hours_old?: number;
  is_remote?: boolean;
}

export type JobSpyJob = z.infer<typeof jobspyJobSchema>;

const MAX_BODY_BYTES = 8_388_608; // 8MB — descriptions are large

export class JobSpyClient {
  private readonly logger: Logger;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(deps: JobSpyClientDeps) {
    this.logger = deps.logger;
    this.baseUrl = deps.serviceUrl.replace(/\/$/, '');
    this.timeoutMs = deps.timeoutMs ?? 120_000;
  }

  async search(searches: JobSpySearchSpec[]): Promise<JobSpyJob[]> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const res = await fetch(`${this.baseUrl}/search`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ searches }),
        signal: controller.signal,
      });

      if (!res.ok) {
        throw new Error(`jobspy service returned ${res.status} ${res.statusText}`);
      }

      const text = await res.text();
      if (text.length > MAX_BODY_BYTES) {
        throw new Error('jobspy response exceeds size limit');
      }

      let body: unknown;
      try {
        body = JSON.parse(text) as unknown;
      } catch {
        throw new Error('jobspy service returned invalid JSON');
      }

      const parsed = jobspyResponseSchema.safeParse(body);
      if (!parsed.success) {
        throw new Error(`jobspy response schema mismatch: ${parsed.error.message.slice(0, 200)}`);
      }

      for (const err of parsed.data.errors) {
        this.logger.warn({ term: err.term, error: err.error }, 'jobspy partial search failure');
      }
      return parsed.data.jobs;
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error(`jobspy search timed out after ${this.timeoutMs}ms`);
      }
      throw err;
    } finally {
      clearTimeout(timeout);
    }
  }

  async health(): Promise<boolean> {
    try {
      const res = await fetch(`${this.baseUrl}/health`, {
        signal: AbortSignal.timeout(5000),
      });
      return res.ok;
    } catch {
      return false;
    }
  }
}
