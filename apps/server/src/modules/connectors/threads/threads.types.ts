import { z } from 'zod';

/**
 * Zod schemas for the official Meta Threads keyword_search API.
 *
 * API reference: https://developers.facebook.com/docs/threads/keyword-search/
 * Endpoint: GET https://graph.threads.net/{version}/keyword_search
 *
 * The API returns public Threads media objects. Most fields are optional in
 * practice, so we only require the fields we depend on (id, timestamp) and
 * treat the rest as optional. Unknown fields are stripped.
 */

export const THREADS_MEDIA_TYPE_VALUES = [
  'TEXT',
  'TEXT_POST',
  'IMAGE',
  'IMAGE_POST',
  'VIDEO',
  'VIDEO_POST',
  'CAROUSEL_ALBUM',
] as const;

const threadsPostSchema = z
  .object({
    id: z.string().min(1),
    text: z.string().optional(),
    media_type: z.string().optional(),
    media_product_type: z.string().optional(),
    permalink: z.string().optional(),
    timestamp: z.string().min(1),
    username: z.string().optional(),
    shortcode: z.string().optional(),
    has_replies: z.boolean().optional(),
    is_quote_post: z.boolean().optional(),
    is_reply: z.boolean().optional(),
    is_reposted: z.boolean().optional(),
  })
  .passthrough();

const threadsSearchResponseSchema = z.object({
  data: z.array(threadsPostSchema),
  paging: z
    .object({
      cursors: z
        .object({
          before: z.string().optional(),
          after: z.string().optional(),
        })
        .passthrough()
        .optional(),
    })
    .passthrough()
    .optional(),
});

export type ThreadsPost = z.infer<typeof threadsPostSchema>;
export type ThreadsSearchResponse = z.infer<typeof threadsSearchResponseSchema>;

/** Result of parsing a raw API response body. */
export interface ThreadsSearchPage {
  posts: ThreadsPost[];
  cursorAfter: string | null;
}

/** Parse an unknown API response body into a validated search page. */
export function parseThreadsSearchResponse(raw: unknown): ThreadsSearchPage {
  const parsed = threadsSearchResponseSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ThreadsResponseValidationError(parsed.error.message);
  }
  const data = parsed.data;
  const cursorAfter = data.paging?.cursors?.after ?? null;
  return { posts: data.data, cursorAfter };
}

/** Error thrown when the Threads API response does not match the expected schema. */
export class ThreadsResponseValidationError extends Error {
  readonly code = 'PARSER_SCHEMA' as const;
  constructor(message: string) {
    super(`Threads response schema validation failed: ${message}`);
    this.name = 'ThreadsResponseValidationError';
  }
}
