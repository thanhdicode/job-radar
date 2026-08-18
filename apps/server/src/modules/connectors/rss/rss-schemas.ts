import { z } from 'zod';

/**
 * Helper: coerce a single object to an array (XML parsers often return
 * a single object for one child element instead of an array).
 */
const arrayOrSingle = <T>(schema: z.ZodType<T>) =>
  z.preprocess((val) => (val === undefined ? [] : Array.isArray(val) ? val : [val]), z.array(schema));

/**
 * Zod schemas for RSS/Atom feed parsing.
 * Feed data is untrusted and validated at this boundary.
 */

const rssItemSchema = z.object({
  title: z.string().min(1).max(512),
  link: z.string().url().optional(),
  description: z.string().max(8192).optional(),
  pubDate: z.string().optional(),
  guid: z.string().max(512).optional(),
});

const rssChannelSchema = z.object({
  title: z.string().min(1).max(512),
  link: z.string().url().optional(),
  description: z.string().max(2048).optional(),
  item: arrayOrSingle(rssItemSchema).default([]),
});

export const rssFeedSchema = z.object({
  rss: z.object({
    channel: rssChannelSchema,
  }),
});

export type RssFeed = z.infer<typeof rssFeedSchema>;
export type RssItem = z.infer<typeof rssItemSchema>;

const atomEntrySchema = z.object({
  title: z.string().min(1).max(512),
  id: z.string().min(1).max(512),
  link: z
    .union([
      z.string().url(),
      z.object({
        '@href': z.string().url(),
        '@rel': z.string().optional(),
        '@type': z.string().optional(),
      }),
    ])
    .optional(),
  summary: z.string().max(8192).optional(),
  content: z.string().max(8192).optional(),
  updated: z.string().optional(),
  published: z.string().optional(),
});

const atomFeedInnerSchema = z.object({
  title: z.string().min(1).max(512),
  id: z.string().min(1).max(512),
  entry: arrayOrSingle(atomEntrySchema).default([]),
});

export const atomFeedSchema = z.object({
  feed: atomFeedInnerSchema,
});

export type AtomFeed = z.infer<typeof atomFeedSchema>;
export type AtomEntry = z.infer<typeof atomEntrySchema>;

// --- Feed configuration ---

export const rssFeedConfigSchema = z.object({
  feedId: z.string().min(1).max(128),
  url: z.string().url(),
  enabled: z.boolean().default(true),
  pollIntervalMs: z.number().int().min(60000).default(300000), // 5 min minimum
  category: z.string().max(128).optional(),
  priority: z.enum(['high', 'normal', 'low']).default('normal'),
  accessBasis: z.string().min(1).max(512),
  accessReviewedAt: z.string().optional(),
});

export type RssFeedConfig = z.infer<typeof rssFeedConfigSchema>;
