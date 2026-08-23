/**
 * ATS connector domain types.
 *
 * Each company is identified by its board slug and the ATS provider it runs on.
 * Jobs are normalized across Greenhouse, Lever, and Ashby into a common shape
 * before being mapped to the canonical RawOpportunityEvent.
 */

export interface AtsCompany {
  slug: string;
  ats: 'greenhouse' | 'lever' | 'ashby';
  name?: string;
}

export interface AtsJob {
  title: string;
  url: string;
  location?: string;
  description?: string;
  publishedAt?: string;
  company: AtsCompany;
}

export interface AtsApiClient {
  fetchJobs(company: AtsCompany): Promise<AtsJob[]>;
}
