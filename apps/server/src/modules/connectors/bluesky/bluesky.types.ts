import { z } from 'zod';

/**
 * Zod schemas for Bluesky Jetstream events.
 *
 * Jetstream is a JSON-over-WebSocket stream derived from the AT Protocol firehose.
 * We subscribe only to `app.bsky.feed.post` commits and validate every inbound
 * frame before touching the rest of the pipeline.
 *
 * Reference: https://github.com/bluesky-social/jetstream
 */

export const BLUESKY_POST_COLLECTION = 'app.bsky.feed.post';

const jetstreamRecordSchema = z
  .object({
    text: z.string().min(1),
    createdAt: z.string().optional(),
    langs: z.array(z.string()).optional(),
    reply: z.unknown().optional(),
    embed: z.unknown().optional(),
  })
  .passthrough();

const jetstreamCommitSchema = z
  .object({
    collection: z.string(),
    operation: z.enum(['create', 'update', 'delete']),
    rkey: z.string(),
    record: z.unknown().optional(),
    cid: z.string().optional(),
  })
  .passthrough();

export const jetstreamEventSchema = z
  .object({
    did: z.string(),
    time_us: z.number().int().nonnegative(),
    kind: z.string(),
    commit: jetstreamCommitSchema.optional(),
  })
  .passthrough();

export type JetstreamCommit = z.infer<typeof jetstreamCommitSchema>;
export type JetstreamEvent = z.infer<typeof jetstreamEventSchema>;
export type JetstreamRecord = z.infer<typeof jetstreamRecordSchema>;

/** Parsed and validated create-post event ready for mapping. */
export interface BlueskyPostEvent {
  did: string;
  rkey: string;
  cid?: string | undefined;
  timeUs: number;
  text: string;
  createdAt?: string | undefined;
  langs?: string[] | undefined;
}

/**
 * Validate a raw Jetstream event and narrow it to a create-post event.
 *
 * Returns `null` for irrelevant or malformed events without throwing, so the
 * stream processor stays alive.
 */
export function parseBlueskyPostEvent(raw: unknown): BlueskyPostEvent | null {
  const parsed = jetstreamEventSchema.safeParse(raw);
  if (!parsed.success) return null;
  const event = parsed.data;
  if (event.kind !== 'commit') return null;
  const commit = event.commit;
  if (!commit) return null;
  if (commit.collection !== BLUESKY_POST_COLLECTION) return null;
  if (commit.operation !== 'create') return null;
  if (!commit.record || typeof commit.record !== 'object') return null;
  const recordParsed = jetstreamRecordSchema.safeParse(commit.record);
  if (!recordParsed.success) return null;
  const record = recordParsed.data;
  return {
    did: event.did,
    rkey: commit.rkey,
    cid: commit.cid,
    timeUs: event.time_us,
    text: record.text,
    createdAt: record.createdAt,
    langs: record.langs,
  };
}
