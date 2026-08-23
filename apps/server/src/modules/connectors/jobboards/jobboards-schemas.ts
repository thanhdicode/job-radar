import { z } from 'zod';

/**
 * Zod schemas for public job board API responses.
 *
 * External payloads are untrusted: every field is validated at the boundary
 * before it reaches the mapper. Unknown extra fields are stripped via .passthrough()
 * avoidance — we only declare what we consume.
 */

/** Remotive: GET https://remotive.com/api/remote-jobs */
export const remotiveJobSchema = z.object({
  id: z.union([z.number(), z.string()]).transform(String),
  url: z.string().url(),
  title: z.string(),
  company_name: z.string().optional(),
  category: z.string().optional(),
  job_type: z.string().optional(),
  candidate_required_location: z.string().optional(),
  description: z.string().optional(),
  publication_date: z.string().optional(),
  tags: z.array(z.string()).optional(),
});

export const remotiveResponseSchema = z.object({
  jobs: z.array(remotiveJobSchema).default([]),
});

/** RemoteOK: GET https://remoteok.com/api — first element is a legal notice. */
export const remoteokJobSchema = z.object({
  slug: z.string().optional(),
  id: z.union([z.number(), z.string()]).optional().transform((v) => (v === undefined ? undefined : String(v))),
  position: z.string().optional(),
  company: z.string().optional(),
  location: z.string().optional(),
  description: z.string().optional(),
  date: z.string().optional(),
  tags: z.array(z.string()).optional(),
  url: z.string().url().optional(),
  apply_url: z.string().url().optional(),
});

export const remoteokResponseSchema = z.array(remoteokJobSchema);

/** HackerNews (Algolia): GET https://hn.algolia.com/api/v1/search_by_date */
export const hnHitSchema = z.object({
  objectID: z.string(),
  title: z.string().nullable().optional(),
  story_title: z.string().nullable().optional(),
  comment_text: z.string().nullable().optional(),
  story_text: z.string().nullable().optional(),
  url: z.string().nullable().optional(),
  author: z.string().nullable().optional(),
  points: z.number().nullable().optional(),
  created_at: z.string(),
});

export const hnResponseSchema = z.object({
  hits: z.array(hnHitSchema).default([]),
});

/** Jobicy: GET https://jobicy.com/api/v2/remote-jobs */
export const jobicyJobSchema = z.object({
  id: z.union([z.number(), z.string()]).transform(String),
  url: z.string().url(),
  jobSlug: z.string().optional(),
  jobTitle: z.string().optional(),
  companyName: z.string().optional(),
  jobGeo: z.string().optional(),
  jobLevel: z.string().optional(),
  jobType: z.array(z.string()).optional(),
  jobIndustry: z.array(z.string()).optional(),
  pubDate: z.string().optional(),
});

export const jobicyResponseSchema = z.object({
  jobs: z.array(jobicyJobSchema).default([]),
});

/** Himalayas: GET https://himalayas.app/jobs/api */
export const himalayasJobSchema = z.object({
  guid: z.string().optional(),
  title: z.string().optional(),
  excerpt: z.string().optional(),
  companyName: z.string().optional(),
  applicationLink: z.string().url().optional(),
  locationRestrictions: z.array(z.string()).nullable().optional(),
  employmentType: z.string().optional(),
  pubDate: z.union([z.number(), z.string()]).optional(),
});

export const himalayasResponseSchema = z.object({
  jobs: z.array(himalayasJobSchema).default([]),
});

/** The Muse: GET https://www.themuse.com/api/public/jobs?page=1 */
export const museJobSchema = z.object({
  id: z.union([z.number(), z.string()]).transform(String),
  name: z.string().optional(),
  publication_date: z.string().optional(),
  locations: z
    .array(z.object({ name: z.string() }))
    .optional()
    .transform((v) => v?.map((l) => l.name) ?? []),
  categories: z
    .array(z.object({ name: z.string() }))
    .optional()
    .transform((v) => v?.map((c) => c.name) ?? []),
  levels: z
    .array(z.object({ name: z.string() }))
    .optional()
    .transform((v) => v?.map((l) => l.name) ?? []),
  refs: z.object({
    landing_page: z.string().url().optional(),
  }),
  contents: z.string().optional(),
});

export const museResponseSchema = z.object({
  results: z.array(museJobSchema).default([]),
});

/** Working Nomads: GET https://www.workingnomads.com/api/exposed_jobs/ */
export const workingNomadsJobSchema = z.object({
  title: z.string().optional(),
  url: z.string().url().optional(),
  company_name: z.string().optional(),
  category_name: z.string().optional(),
  location: z.string().optional(),
  pub_date: z.string().optional(),
  description: z.string().optional(),
  id: z.union([z.number(), z.string()]).optional().transform((v) => (v === undefined ? undefined : String(v))),
});

export const workingNomadsResponseSchema = z.array(workingNomadsJobSchema);

/** SmartRecruiters: GET https://api.smartrecruiters.com/v1/companies/{id}/postings */
export const srPostingSchema = z.object({
  id: z.string(),
  name: z.string().optional(),
  releasedDate: z.string().optional(),
  location: z
    .object({
      city: z.string().nullable().optional(),
      country: z.string().nullable().optional(),
      remote: z.boolean().nullable().optional(),
    })
    .optional(),
  ref: z.string().optional(),
});

export const srResponseSchema = z.object({
  totalFound: z.number().default(0),
  content: z.array(srPostingSchema).default([]),
});

/** Workable widget API: GET https://apply.workable.com/api/v1/widget/accounts/{account} */
export const workableJobSchema = z.object({
  title: z.string().optional(),
  shortlink: z.string().url().optional(),
  country: z.string().nullable().optional(),
  city: z.string().nullable().optional(),
  published_on: z.string().optional(),
  department: z.string().nullable().optional(),
  code: z.string().optional(),
});

export const workableAccountSchema = z.object({
  name: z.string().optional(),
  jobs: z.array(workableJobSchema).default([]),
});

/** Landing.jobs: GET https://landing.jobs/api/v1/jobs?page=1 */
export const landingJobsLocationSchema = z
  .object({
    city: z.string().nullable().optional(),
    country_code: z.string().nullable().optional(),
  })
  .transform((loc) => {
    const parts = [loc.city, loc.country_code].filter((p): p is string => typeof p === 'string');
    return parts.join(', ') || undefined;
  });

export const landingJobsOfferSchema = z.object({
  id: z.union([z.number(), z.string()]).transform(String),
  title: z.string().optional(),
  url: z.string().url().optional(),
  locations: z.array(landingJobsLocationSchema).nullable().optional(),
  remote: z.boolean().nullable().optional(),
  published_at: z.string().nullable().optional(),
  role_description: z.string().nullable().optional(),
  type: z.string().nullable().optional(),
  tags: z.array(z.string()).nullable().optional(),
});

export const landingJobsResponseSchema = z.array(landingJobsOfferSchema);

/** MyCareersFuture SG: POST https://api.mycareersfuture.gov.sg/v2/search */
export const mcfResultSchema = z.object({
  title: z.string().optional(),
  postedCompany: z
    .union([
      z.string(),
      z.object({ name: z.string().nullable().optional() }).passthrough(),
    ])
    .nullable()
    .optional(),
  categories: z
    .array(z.object({ category: z.string() }))
    .nullable()
    .optional()
    .transform((v) => v?.map((c) => c.category) ?? []),
  employmentTypes: z
    .array(z.object({ employmentType: z.string() }))
    .nullable()
    .optional()
    .transform((v) => v?.map((t) => t.employmentType) ?? []),
  metadata: z
    .object({
      jobDetailsUrl: z.string().url().optional(),
      newPostingDate: z.string().nullable().optional(),
    })
    .passthrough()
    .optional()
    .transform((v) => v ?? undefined),
});

export const mcfResponseSchema = z.object({
  results: z.array(mcfResultSchema).default([]),
});
