import { z } from 'zod';

/**
 * Zod schemas for Mastodon Status and streaming events.
 *
 * We validate only the fields needed to map into the canonical event. Unknown
 * fields are preserved in rawPayload.
 */

const accountSchema = z
  .object({
    id: z.string().optional(),
    acct: z.string().optional(),
    username: z.string().optional(),
    display_name: z.string().optional(),
  })
  .passthrough();

const tagSchema = z
  .object({
    name: z.string(),
  })
  .passthrough();

export const statusSchema = z
  .object({
    id: z.string(),
    uri: z.string(),
    url: z.string().optional(),
    content: z.string(),
    created_at: z.string(),
    language: z.string().nullable().optional(),
    visibility: z.string().optional(),
    spoiler_text: z.string().optional(),
    account: accountSchema.default({}),
    tags: z.array(tagSchema).default([]),
    reblog: z.unknown().nullable().optional(),
  })
  .passthrough();

export type MastodonStatus = z.infer<typeof statusSchema>;

/** Validate a raw Mastodon status object. Returns null for invalid payloads. */
export function parseMastodonStatus(raw: unknown): MastodonStatus | null {
  const parsed = statusSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}
