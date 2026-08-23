/**
 * Job board connector domain types.
 *
 * Aggregates public, key-free job board APIs (Remotive, RemoteOK, HackerNews
 * via Algolia) into a normalized JobBoardPost before mapping to the canonical
 * RawOpportunityEvent. All providers expose documented public APIs with
 * published terms; no credentials are required and no private endpoints are
 * used.
 */

export type JobBoardProvider =
  | 'remotive'
  | 'remoteok'
  | 'hackernews'
  | 'jobicy'
  | 'himalayas'
  | 'themuse'
  | 'workingnomads'
  | 'smartrecruiters'
  | 'workable'
  | 'landingjobs'
  | 'mycareersfuture';

export const JOB_BOARD_PROVIDERS: readonly JobBoardProvider[] = [
  'remotive',
  'remoteok',
  'hackernews',
  'jobicy',
  'himalayas',
  'themuse',
  'workingnomads',
  'smartrecruiters',
  'workable',
  'landingjobs',
  'mycareersfuture',
] as const;

export interface JobBoardSource {
  provider: JobBoardProvider;
  /** Optional operator label. */
  name?: string;
  /** HackerNews only: search query for the Algolia search_by_date endpoint. */
  query?: string;
  /** SmartRecruiters/Workable only: company identifier (e.g. 'deliveryhero', 'pandadoc'). */
  company?: string;
  /** MyCareersFuture only: search keyword (e.g. 'developer'). */
  mcfSearch?: string;
  enabled: boolean;
}

export interface JobBoardPost {
  provider: JobBoardProvider;
  /** Stable unique id assigned by the source platform. */
  externalId: string;
  title: string;
  url: string;
  /** Company / poster name when the API exposes it. */
  company?: string;
  location?: string;
  /** Plain-text job description or post body (HTML stripped upstream). */
  description?: string;
  /** ISO 8601 publication timestamp when available. */
  publishedAt?: string;
  /** Tags/categories exposed by the API (already normalized to strings). */
  tags: string[];
  source: JobBoardSource;
}

export interface JobBoardApiClient {
  fetchPosts(source: JobBoardSource): Promise<JobBoardPost[]>;
}
