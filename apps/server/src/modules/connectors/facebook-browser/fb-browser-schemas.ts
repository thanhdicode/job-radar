import { z } from 'zod';

/**
 * Zod schemas for Facebook browser crawler webhook payloads.
 * All crawler-supplied data is untrusted and validated at this boundary.
 */

const matchedKeywordSchema = z.object({
  keyword: z.string().min(1).max(256),
  category: z.string().min(1).max(128),
  locale: z.string().min(1).max(16),
});

const fbPostSchema = z.object({
  post_id: z.string().min(1).max(256),
  group_id: z.string().min(1).max(128),
  group_name: z.string().max(512).optional(),
  author_name: z.string().max(256).optional(),
  author_profile_url: z.string().url().optional(),
  text: z.string().max(16384).default(''),
  post_url: z.string().url().optional(),
  timestamp: z.string().datetime().optional(),
  images: z.array(z.string().url()).max(20).default([]),
  reaction_count: z.number().int().min(0).optional(),
  comment_count: z.number().int().min(0).optional(),
  share_count: z.number().int().min(0).optional(),
});

const matchedJobSchema = z.object({
  post: fbPostSchema,
  matched_keywords: z.array(matchedKeywordSchema).min(1).max(50),
  buyer_intent_score: z.number().int().min(0).max(100),
  locale: z.string().min(1).max(16),
});

export const webhookPayloadSchema = z.object({
  schema_version: z.literal(1),
  source_id: z.string().min(1).max(128),
  posts: z.array(matchedJobSchema).max(200),
});

export type WebhookPayload = z.infer<typeof webhookPayloadSchema>;
export type FbPostData = z.infer<typeof fbPostSchema>;
export type MatchedJobData = z.infer<typeof matchedJobSchema>;
export type MatchedKeywordData = z.infer<typeof matchedKeywordSchema>;

// --- Crawler health response ---

export const crawlerHealthSchema = z.object({
  status: z.string().min(1),
  crawler_state: z.string().min(1),
  last_crawl_at: z.string().datetime().optional(),
  groups_active: z.number().int().min(0),
  groups_total: z.number().int().min(0),
  session_valid: z.boolean(),
  uptime_seconds: z.number().min(0),
});

export type CrawlerHealth = z.infer<typeof crawlerHealthSchema>;

// --- Connector config ---

export const fbBrowserConnectorConfigSchema = z.object({
  sourceId: z.string().min(1).max(128).default('facebook_browser'),
  crawlerBaseUrl: z.string().url(),
  crawlIntervalMs: z.number().int().min(60000).default(900000), // 15 min
  webhookTimeoutMs: z.number().int().min(1000).default(10000),
  enabled: z.boolean().default(true),
});

export type FbBrowserConnectorConfig = z.infer<typeof fbBrowserConnectorConfigSchema>;
