import { z } from 'zod';

/**
 * Zod schemas for the JobSpy sidecar service responses.
 * The service response is untrusted — validate at the boundary.
 */

export const jobspyJobSchema = z.object({
  external_id: z.string().min(1),
  site: z.string(),
  title: z.string().min(1),
  company: z.string().nullable().optional(),
  location: z.string().nullable().optional(),
  url: z.string().url().nullable().optional(),
  description: z.string().nullable().optional(),
  job_type: z.string().nullable().optional(),
  is_remote: z.boolean().default(false),
  date_posted: z.string().nullable().optional(),
});

export const jobspyResponseSchema = z.object({
  jobs: z.array(jobspyJobSchema).default([]),
  errors: z
    .array(z.object({ term: z.string(), error: z.string() }))
    .default([]),
});
