import { z } from 'zod';

const booleanString = z
  .string()
  .transform((v) => v.toLowerCase() === 'true' || v === '1');

const positiveInt = z
  .string()
  .transform((v) => {
    const n = Number.parseInt(v, 10);
    if (!Number.isFinite(n)) throw new Error(`not an integer: ${v}`);
    return n;
  })
  .refine((n) => n >= 0, { message: 'must be >= 0' });

const positiveDuration = positiveInt.refine((n) => n > 0, { message: 'must be > 0' });

const booleanLike = z
  .union([z.boolean(), z.string()])
  .transform((v) => (typeof v === 'boolean' ? v : v.toLowerCase() === 'true' || v === '1'));

const mastodonInstanceSchema = z.object({
  id: z.string().min(1),
  name: z.string().optional(),
  baseUrl: z.string().url(),
  accessToken: z.string().min(1),
  streams: z.array(z.string().min(1)).default(['public']),
  enabled: booleanLike.default(true),
});

function parseMastodonInstancesJson(raw: string): MastodonInstance[] {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '[]') return [];
  const parsed: unknown = JSON.parse(trimmed);
  const arr = Array.isArray(parsed) ? parsed : [parsed];
  return arr.map((item, idx) =>
    mastodonInstanceSchema.parse(item, { path: [`instances[${idx}]`] }),
  ) as MastodonInstance[];
}

const telegramSourceChatSchema = z.object({
  chatId: z.string().min(1),
  name: z.string().optional(),
  username: z.string().optional(),
  enabled: booleanLike.default(true),
  category: z.string().optional(),
  priority: z.enum(['high', 'normal', 'low']).optional(),
});

function parseTelegramSourceChatsJson(raw: string): TelegramSourceChat[] {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '[]') return [];
  const parsed: unknown = JSON.parse(trimmed);
  const arr = Array.isArray(parsed) ? parsed : [parsed];
  return arr.map((item, idx) =>
    telegramSourceChatSchema.parse(item, { path: [`chats[${idx}]`] }),
  ) as TelegramSourceChat[];
}

const discordAllowedChannelSchema = z.object({
  channelId: z.string().min(1),
  name: z.string().optional(),
  enabled: booleanLike.default(true),
});

const discordAllowedGuildSchema = z.object({
  guildId: z.string().min(1),
  name: z.string().optional(),
  enabled: booleanLike.default(true),
  channels: z.array(discordAllowedChannelSchema).default([]),
});

function parseDiscordAllowedGuildsJson(raw: string): DiscordAllowedGuild[] {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '[]') return [];
  const parsed: unknown = JSON.parse(trimmed);
  const arr = Array.isArray(parsed) ? parsed : [parsed];
  return arr.map((item, idx) =>
    discordAllowedGuildSchema.parse(item, { path: [`guilds[${idx}]`] }),
  ) as DiscordAllowedGuild[];
}

function parseUrlList(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

const atsCompanySchema = z.object({
  slug: z.string().min(1),
  ats: z.enum(['greenhouse', 'lever', 'ashby']),
  name: z.string().optional(),
});

function parseAtsCompaniesJson(raw: string): AtsCompany[] {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '[]') return [];
  const parsed: unknown = JSON.parse(trimmed);
  const arr = Array.isArray(parsed) ? parsed : [parsed];
  return arr.map((item, idx) =>
    atsCompanySchema.parse(item, { path: [`companies[${idx}]`] }),
  ) as AtsCompany[];
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_VERSION: z.string().default('dev'),
  APP_BASE_URL: z.string().url().default('http://localhost:3000'),
  APP_TIMEZONE: z.string().default('Asia/Ho_Chi_Minh'),
  /** Comma-separated extra CORS origins for the API (e.g. dashboard origin). */
  ALLOWED_ORIGINS: z.string().default(''),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  DATABASE_POOL_MIN: positiveInt.default('2'),
  DATABASE_POOL_MAX: positiveInt.default('20'),

  VALKEY_URL: z.string().min(1, 'VALKEY_URL is required'),
  QUEUE_PREFIX: z.string().default('openjob'),

  SESSION_SECRET: z.string().default('CHANGE_ME'),
  ADMIN_EMAIL: z.string().default(''),
  ADMIN_PASSWORD_BOOTSTRAP: z.string().default(''),

  TELEGRAM_BOT_TOKEN: z.string().default(''),
  TELEGRAM_ALERT_CHAT_ID: z.string().default(''),
  TELEGRAM_OWNER_USER_ID: z.string().default(''),
  TELEGRAM_WEBHOOK_SECRET: z.string().default(''),
  TELEGRAM_WEBHOOK_PATH_SECRET: z.string().default(''),
  ALERT_MAX_AGE_SECONDS: positiveInt.default('900'),

  THREADS_ENABLED: booleanString.default('false'),
  THREADS_ACCESS_TOKEN: z.string().default(''),
  THREADS_APP_ID: z.string().default(''),
  THREADS_APP_SECRET: z.string().default(''),
  THREADS_API_BASE_URL: z
    .string()
    .url()
    .default('https://graph.threads.net'),
  THREADS_API_VERSION: z.string().min(1).default('v1.0'),
  THREADS_SEARCH_INTERVAL_MS: positiveInt.default('60000'),
  THREADS_SEARCH_LIMIT: positiveInt.default('25'),
  THREADS_MAX_CONCURRENT_QUERIES: positiveInt.default('2'),
  THREADS_REQUEST_TIMEOUT_MS: positiveInt.default('10000'),
  THREADS_QUERY_LOOKBACK_SECONDS: positiveInt.default('300'),
  THREADS_POLL_BASE_MS: positiveInt.default('10000'),
  THREADS_POLL_MAX_MS: positiveInt.default('300000'),
  THREADS_QUERY_OVERLAP_SECONDS: positiveInt.default('60'),
  THREADS_MAX_RETRIES: positiveInt.default('4'),

  X_ENABLED: booleanString.default('false'),
  X_BEARER_TOKEN: z.string().default(''),
  X_API_BASE_URL: z.string().url().default('https://api.x.com'),
  X_STREAM_CONNECT_TIMEOUT_MS: positiveDuration.default('30000'),
  X_STREAM_IDLE_TIMEOUT_MS: positiveDuration.default('60000'),
  X_STREAM_MAX_EVENT_BYTES: positiveDuration.default('1048576'),
  X_RECONNECT_MIN_MS: positiveDuration.default('1000'),
  X_RECONNECT_MAX_MS: positiveDuration.default('300000'),
  X_RULE_RECONCILE_ON_START: booleanString.default('true'),
  X_RULE_NAMESPACE: z.string().default('openjob'),
  X_MAX_ACTIVE_RULES: positiveDuration.default('1000'),
  X_MAX_RULE_LENGTH: positiveDuration.default('1024'),
  X_DAILY_POST_READ_SOFT_LIMIT: positiveInt.default('5000'),
  X_DAILY_POST_READ_HARD_LIMIT: positiveInt.default('10000'),
  X_MONTHLY_POST_READ_SOFT_LIMIT: positiveInt.default('50000'),
  X_MONTHLY_POST_READ_HARD_LIMIT: positiveInt.default('100000'),
  X_COST_GUARD_ENABLED: booleanString.default('true'),
  X_INCLUDE_REPLIES: booleanString.default('true'),
  X_INCLUDE_RETWEETS: booleanString.default('false'),
  X_LANGUAGE_MODE: z.enum(['none', 'hint', 'strict']).default('hint'),

  BLUESKY_ENABLED: booleanString.default('false'),
  BLUESKY_JETSTREAM_URLS: z.string().default('wss://jetstream.bsky.app/subscribe'),
  BLUESKY_RECONNECT_MIN_MS: positiveInt.default('1000'),
  BLUESKY_RECONNECT_MAX_MS: positiveInt.default('300000'),
  BLUESKY_IDLE_TIMEOUT_MS: positiveInt.default('60000'),
  BLUESKY_CONNECT_TIMEOUT_MS: positiveInt.default('30000'),
  BLUESKY_CURSOR_OVERLAP_US: positiveInt.default('1000000'),
  BLUESKY_MAX_EVENT_BYTES: positiveInt.default('1048576'),

  MASTODON_ENABLED: booleanString.default('false'),
  MASTODON_INSTANCES_JSON: z.string().default('[]'),
  MASTODON_CONNECT_TIMEOUT_MS: positiveInt.default('30000'),
  MASTODON_IDLE_TIMEOUT_MS: positiveInt.default('60000'),
  MASTODON_RECONNECT_MIN_MS: positiveInt.default('1000'),
  MASTODON_RECONNECT_MAX_MS: positiveInt.default('300000'),
  MASTODON_MAX_EVENT_BYTES: positiveInt.default('1048576'),
  MASTODON_INCLUDE_REBLOGS: booleanString.default('false'),

  TELEGRAM_SOURCE_ENABLED: booleanString.default('false'),
  TELEGRAM_SOURCE_BOT_TOKEN: z.string().default(''),
  TELEGRAM_SOURCE_WEBHOOK_SECRET: z.string().default(''),
  TELEGRAM_SOURCE_WEBHOOK_PATH_SECRET: z.string().default(''),
  TELEGRAM_SOURCE_ALLOWED_CHATS_JSON: z.string().default('[]'),
  TELEGRAM_SOURCE_INCLUDE_GROUPS: booleanString.default('true'),
  TELEGRAM_SOURCE_INCLUDE_SUPERGROUPS: booleanString.default('true'),
  TELEGRAM_SOURCE_INCLUDE_CHANNELS: booleanString.default('true'),
  TELEGRAM_SOURCE_INCLUDE_BOT_MESSAGES: booleanString.default('false'),
  TELEGRAM_SOURCE_INCLUDE_EDITED_MESSAGES: booleanString.default('false'),
  TELEGRAM_SOURCE_MAX_TEXT_LENGTH: positiveInt.default('4096'),

  DISCORD_ENABLED: booleanString.default('false'),
  DISCORD_BOT_TOKEN: z.string().default(''),
  DISCORD_ALLOWED_GUILDS_JSON: z.string().default('[]'),
  DISCORD_MESSAGE_CONTENT_INTENT: booleanString.default('true'),
  DISCORD_INCLUDE_BOT_MESSAGES: booleanString.default('false'),
  DISCORD_INCLUDE_WEBHOOK_MESSAGES: booleanString.default('false'),
  DISCORD_INCLUDE_MESSAGE_UPDATES: booleanString.default('false'),
  DISCORD_INCLUDE_THREADS: booleanString.default('true'),
  DISCORD_GATEWAY_CONNECT_TIMEOUT_MS: positiveInt.default('30000'),
  DISCORD_GATEWAY_IDLE_TIMEOUT_MS: positiveInt.default('60000'),
  DISCORD_RECONNECT_MIN_MS: positiveInt.default('1000'),
  DISCORD_RECONNECT_MAX_MS: positiveInt.default('300000'),
  DISCORD_MAX_EVENT_BYTES: positiveInt.default('1048576'),
  DISCORD_MAX_INFLIGHT_MESSAGES: positiveInt.default('256'),

  ENRICHMENT_ENABLED: booleanString.default('false'),
  ENRICHMENT_PROVIDER: z.string().default('disabled'),
  ENRICHMENT_MODEL: z.string().default('gpt-4o-mini'),
  ENRICHMENT_API_KEY: z.string().default(''),
  ENRICHMENT_TIMEOUT_MS: positiveInt.default('8000'),
  ENRICHMENT_MAX_CONCURRENCY: positiveInt.default('2'),
  ENRICHMENT_DAILY_COST_LIMIT_USD: z
    .string()
    .transform((v) => Number.parseFloat(v))
    .refine((n) => n >= 0, { message: 'must be >= 0' })
    .default('0'),
  ENRICHMENT_MONTHLY_COST_LIMIT_USD: z
    .string()
    .transform((v) => Number.parseFloat(v))
    .default('0'),
  ENRICHMENT_MAX_REQUESTS_PER_DAY: positiveInt.default('100'),
  ENRICHMENT_MIN_BAND: z.enum(['HOT', 'CRITICAL', 'REVIEW']).default('HOT'),

  // RSS/Atom secondary connector
  RSS_ENABLED: booleanString.default('false'),
  RSS_FEEDS_JSON: z.string().default('[]'),
  RSS_POLL_INTERVAL_MS: positiveInt.default('300000'),

  // Facebook browser crawler connector
  FB_BROWSER_ENABLED: booleanString.default('false'),
  FB_BROWSER_CRAWLER_BASE_URL: z.string().url().default('http://localhost:8100'),
  FB_BROWSER_CRAWL_INTERVAL_MS: positiveInt.default('900000'),
  FB_BROWSER_WEBHOOK_SECRET: z.string().default(''),

  // ATS (Applicant Tracking System) connector — public job board APIs
  ATS_ENABLED: booleanString.default('false'),
  ATS_COMPANIES_JSON: z.string().default('[]'),
  ATS_POLL_INTERVAL_MS: positiveInt.default('300000'),
  ATS_REQUEST_TIMEOUT_MS: positiveInt.default('10000'),

  // Job boards connector — public, key-free APIs (Remotive, RemoteOK, HackerNews)
  JOBBOARDS_ENABLED: booleanString.default('false'),
  JOBBOARDS_SOURCES_JSON: z.string().default(
    '[{"provider":"remotive","enabled":true},{"provider":"remoteok","enabled":true},{"provider":"jobicy","enabled":true},{"provider":"himalayas","enabled":true},{"provider":"themuse","enabled":true},{"provider":"workingnomads","enabled":true},{"provider":"landingjobs","enabled":true},{"provider":"mycareersfuture","enabled":true,"mcfSearch":"developer"},{"provider":"hackernews","enabled":true,"query":"who is hiring OR looking for a developer OR freelance"}]',
  ),
  JOBBOARDS_POLL_INTERVAL_MS: positiveInt.default('300000'),
  JOBBOARDS_REQUEST_TIMEOUT_MS: positiveInt.default('15000'),

  // Reddit connector — official OAuth Data API; stays OFF until terms review
  REDDIT_ENABLED: booleanString.default('false'),
  REDDIT_CLIENT_ID: z.string().default(''),
  REDDIT_CLIENT_SECRET: z.string().default(''),
  REDDIT_USER_AGENT: z.string().default('platform:openjob:v1.0.0 (by /u/openjob_operator)'),
  REDDIT_SUBREDDITS_JSON: z.string().default(
    '[{"name":"forhire","enabled":true},{"name":"jobbit","enabled":true},{"name":"hiring","enabled":true}]',
  ),
  REDDIT_POLL_INTERVAL_MS: positiveInt.default('600000'),
  REDDIT_REQUEST_TIMEOUT_MS: positiveInt.default('15000'),

  // JobSpy sidecar connector — scrapes Indeed/Glassdoor/ZipRecruiter via the
  // Python service in apps/jobspy-service. OFF by default: operator explicitly
  // accepts platform ToS risk before enabling. Personal use only.
  JOBSPY_ENABLED: booleanString.default('false'),
  JOBSPY_SERVICE_URL: z.string().url().default('http://localhost:8200'),
  JOBSPY_SEARCHES_JSON: z.string().default(
    '[{"term":"freelance developer","sites":["indeed","glassdoor"],"is_remote":true}]',
  ),
  JOBSPY_POLL_INTERVAL_MS: positiveInt.default('1800000'),
  JOBSPY_REQUEST_TIMEOUT_MS: positiveInt.default('120000'),

  ANDROID_BRIDGE_ENABLED: booleanString.default('false'),
  ANDROID_BRIDGE_AUTH_TOKEN: z.string().default(''),
  ANDROID_BRIDGE_REQUEST_TIMEOUT_MS: positiveInt.default('10000'),
  ANDROID_BRIDGE_MAX_BODY_KB: positiveInt.default('32'),
  ANDROID_BRIDGE_RATE_LIMIT_PER_MIN: positiveInt.default('60'),
  ANDROID_BRIDGE_PAIRING_TTL_SECONDS: positiveInt.default('300'),
  ANDROID_BRIDGE_TIMESTAMP_SKEW_SECONDS: positiveInt.default('120'),
  // JSON array of allowed Facebook package names. Default: katana + lite.
  ANDROID_BRIDGE_FACEBOOK_PACKAGES_JSON: z
    .string()
    .default('["com.facebook.katana","com.facebook.lite"]'),

  RAW_PAYLOAD_RETENTION_DAYS: positiveInt.default('7'),
  OPPORTUNITY_RETENTION_DAYS: positiveInt.default('180'),
  AUDIT_RETENTION_DAYS: positiveInt.default('365'),

  // Cross-source dedup merge window (days). Same canonical job seen within the
  // window collapses to one opportunity/lead.
  DEDUP_MERGE_WINDOW_DAYS: positiveInt.default('30'),

  METRICS_ENABLED: booleanString.default('true'),
  METRICS_PORT: positiveInt.default('9464'),
  OTEL_ENABLED: booleanString.default('false'),
  OTEL_EXPORTER_OTLP_ENDPOINT: z.string().default(''),
});

export type AppConfig = z.infer<typeof envSchema>;

export interface TelegramConfig {
  botToken: string;
  alertChatId: string;
  ownerUserId: string;
  webhookSecret: string;
  webhookPathSecret: string;
  alertMaxAgeSeconds: number;
  /** True when a real bot token is configured (non-empty). */
  enabled: boolean;
}

export interface ThreadsConfig {
  enabled: boolean;
  accessToken: string;
  apiBaseUrl: string;
  apiVersion: string;
  searchIntervalMs: number;
  searchLimit: number;
  maxConcurrentQueries: number;
  requestTimeoutMs: number;
  queryLookbackSeconds: number;
  maxRetries: number;
}

export interface BlueskyConfig {
  enabled: boolean;
  jetstreamUrls: string[];
  reconnectMinMs: number;
  reconnectMaxMs: number;
  idleTimeoutMs: number;
  connectTimeoutMs: number;
  cursorOverlapUs: number;
  maxEventBytes: number;
}

export interface MastodonInstance {
  id: string;
  name?: string;
  baseUrl: string;
  accessToken: string;
  streams: string[];
  enabled: boolean;
}

export interface MastodonConfig {
  enabled: boolean;
  instances: MastodonInstance[];
  connectTimeoutMs: number;
  idleTimeoutMs: number;
  reconnectMinMs: number;
  reconnectMaxMs: number;
  maxEventBytes: number;
  includeReblogs: boolean;
}

export interface XConfig {
  enabled: boolean;
  bearerToken: string;
  apiBaseUrl: string;
  streamConnectTimeoutMs: number;
  streamIdleTimeoutMs: number;
  streamMaxEventBytes: number;
  reconnectMinMs: number;
  reconnectMaxMs: number;
  ruleReconcileOnStart: boolean;
  ruleNamespace: string;
  maxActiveRules: number;
  maxRuleLength: number;
  dailyPostReadSoftLimit: number;
  dailyPostReadHardLimit: number;
  monthlyPostReadSoftLimit: number;
  monthlyPostReadHardLimit: number;
  costGuardEnabled: boolean;
  includeReplies: boolean;
  includeRetweets: boolean;
  languageMode: 'none' | 'hint' | 'strict';
}

export interface TelegramSourceChat {
  chatId: string;
  name?: string;
  username?: string;
  enabled: boolean;
  /** Optional operator-defined bounded category label (never raw chat id). */
  category?: string;
  /** Optional operator priority hint (metadata only; never modifies FastScore). */
  priority?: 'high' | 'normal' | 'low';
}

export interface TelegramSourceConfig {
  enabled: boolean;
  botToken: string;
  webhookSecret: string;
  webhookPathSecret: string;
  allowedChats: TelegramSourceChat[];
  includeGroups: boolean;
  includeSupergroups: boolean;
  includeChannels: boolean;
  includeBotMessages: boolean;
  includeEditedMessages: boolean;
  maxTextLength: number;
}

export interface DiscordAllowedChannel {
  channelId: string;
  name?: string;
  enabled: boolean;
}

export interface DiscordAllowedGuild {
  guildId: string;
  name?: string;
  enabled: boolean;
  channels: DiscordAllowedChannel[];
}

export interface DiscordConfig {
  enabled: boolean;
  botToken: string;
  allowedGuilds: DiscordAllowedGuild[];
  messageContentIntent: boolean;
  includeBotMessages: boolean;
  includeWebhookMessages: boolean;
  includeMessageUpdates: boolean;
  includeThreads: boolean;
  gatewayConnectTimeoutMs: number;
  gatewayIdleTimeoutMs: number;
  reconnectMinMs: number;
  reconnectMaxMs: number;
  maxEventBytes: number;
  maxInflightMessages: number;
}

export interface AndroidBridgeConfig {
  enabled: boolean;
  /** Internal auth token for the bridge API (separate from per-device credentials). */
  authToken: string;
  requestTimeoutMs: number;
  maxBodyKb: number;
  rateLimitPerMin: number;
  pairingTtlSeconds: number;
  timestampSkewSeconds: number;
  facebookPackages: string[];
}

export interface EnrichmentConfig {
  enabled: boolean;
  provider: string;
  model: string;
  apiKey: string;
  timeoutMs: number;
  maxConcurrency: number;
  dailyCostLimitUsd: number;
  monthlyCostLimitUsd: number;
  maxRequestsPerDay: number;
  minBand: 'HOT' | 'CRITICAL' | 'REVIEW';
}

export interface RssFeedConfigEntry {
  feedId: string;
  url: string;
  enabled: boolean;
  pollIntervalMs: number;
  category?: string;
  priority: 'high' | 'normal' | 'low';
  accessBasis: string;
  accessReviewedAt?: string;
}

export interface RssConfig {
  enabled: boolean;
  feeds: RssFeedConfigEntry[];
  pollIntervalMs: number;
}
export interface FbBrowserConfig {
  enabled: boolean;
  crawlerBaseUrl: string;
  crawlIntervalMs: number;
  webhookSecret: string;
}

export interface AtsCompany {
  slug: string;
  ats: 'greenhouse' | 'lever' | 'ashby';
  name?: string;
}

export interface AtsConfig {
  enabled: boolean;
  companies: AtsCompany[];
  pollIntervalMs: number;
  requestTimeoutMs: number;
}

export interface JobBoardsSourceConfig {
  provider: (typeof JOB_BOARD_PROVIDERS)[number];
  name?: string;
  /** HackerNews only: Algolia search query. */
  query?: string;
  /** SmartRecruiters/Workable only: company identifier. */
  company?: string;
  /** MyCareersFuture only: search keyword. */
  mcfSearch?: string;
  enabled: boolean;
}

export interface JobBoardsConfig {
  enabled: boolean;
  sources: JobBoardsSourceConfig[];
  pollIntervalMs: number;
  requestTimeoutMs: number;
}

export interface RedditSubredditConfig {
  name: string;
  enabled: boolean;
}

export interface RedditConfig {
  enabled: boolean;
  clientId: string;
  clientSecret: string;
  userAgent: string;
  subreddits: RedditSubredditConfig[];
  pollIntervalMs: number;
  requestTimeoutMs: number;
}

export interface JobSpySearchConfig {
  term: string;
  location?: string;
  country_indeed?: string;
  sites: string[];
  results_wanted?: number;
  hours_old?: number;
  is_remote?: boolean;
}

export interface JobSpyConfig {
  enabled: boolean;
  serviceUrl: string;
  searches: JobSpySearchConfig[];
  pollIntervalMs: number;
  requestTimeoutMs: number;
}

export interface ParsedConfig {
  env: AppConfig;
  telegram: TelegramConfig;
  threads: ThreadsConfig;
  bluesky: BlueskyConfig;
  mastodon: MastodonConfig;
  x: XConfig;
  telegramSource: TelegramSourceConfig;
  discord: DiscordConfig;
  androidBridge: AndroidBridgeConfig;
  enrichment: EnrichmentConfig;
  rss: RssConfig;
  fbBrowser: FbBrowserConfig;
  ats: AtsConfig;
  jobboards: JobBoardsConfig;
  reddit: RedditConfig;
  jobspy: JobSpyConfig;
  /** Extra CORS origins parsed from ALLOWED_ORIGINS (csv). */
  allowedOrigins: string[];
  isProduction: boolean;
}

const PLACEHOLDER_SECRETS = new Set(['CHANGE_ME', 'change_me', '']);

export function parseConfig(input: Record<string, string | undefined>): ParsedConfig {
  const filled: Record<string, string> = {};
  for (const [k, v] of Object.entries(input)) {
    filled[k] = v ?? '';
  }
  const parsed = envSchema.safeParse(filled);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join('; ');
    throw new ConfigError('CONFIG_INVALID', `Invalid configuration: ${issues}`);
  }
  const env = parsed.data;

  if (env.NODE_ENV === 'production') {
    if (PLACEHOLDER_SECRETS.has(env.TELEGRAM_BOT_TOKEN) === false && env.TELEGRAM_BOT_TOKEN.length < 10) {
      throw new ConfigError('CONFIG_INVALID', 'TELEGRAM_BOT_TOKEN looks invalid for production');
    }
  }

  const telegram: TelegramConfig = {
    botToken: env.TELEGRAM_BOT_TOKEN,
    alertChatId: env.TELEGRAM_ALERT_CHAT_ID,
    ownerUserId: env.TELEGRAM_OWNER_USER_ID,
    webhookSecret: env.TELEGRAM_WEBHOOK_SECRET,
    webhookPathSecret: env.TELEGRAM_WEBHOOK_PATH_SECRET,
    alertMaxAgeSeconds: env.ALERT_MAX_AGE_SECONDS,
    enabled: env.TELEGRAM_BOT_TOKEN.length > 0,
  };

  // Threads connector — fail fast when enabled but required config is missing/invalid.
  const threadsEnabled = env.THREADS_ENABLED;
  if (threadsEnabled) {
    if (env.THREADS_ACCESS_TOKEN.length < 10) {
      throw new ConfigError(
        'CONFIG_INVALID',
        'THREADS_ACCESS_TOKEN is required and looks invalid when THREADS_ENABLED=true',
      );
    }
    if (env.THREADS_SEARCH_LIMIT < 1 || env.THREADS_SEARCH_LIMIT > 100) {
      throw new ConfigError(
        'CONFIG_INVALID',
        'THREADS_SEARCH_LIMIT must be between 1 and 100 (Threads API max is 100)',
      );
    }
    if (env.THREADS_MAX_CONCURRENT_QUERIES < 1) {
      throw new ConfigError(
        'CONFIG_INVALID',
        'THREADS_MAX_CONCURRENT_QUERIES must be >= 1',
      );
    }
    if (env.THREADS_SEARCH_INTERVAL_MS < 1000) {
      throw new ConfigError(
        'CONFIG_INVALID',
        'THREADS_SEARCH_INTERVAL_MS must be >= 1000 to respect Threads API limits',
      );
    }
  }

  const threads: ThreadsConfig = {
    enabled: threadsEnabled,
    accessToken: env.THREADS_ACCESS_TOKEN,
    apiBaseUrl: env.THREADS_API_BASE_URL,
    apiVersion: env.THREADS_API_VERSION,
    searchIntervalMs: env.THREADS_SEARCH_INTERVAL_MS,
    searchLimit: env.THREADS_SEARCH_LIMIT,
    maxConcurrentQueries: env.THREADS_MAX_CONCURRENT_QUERIES,
    requestTimeoutMs: env.THREADS_REQUEST_TIMEOUT_MS,
    queryLookbackSeconds: env.THREADS_QUERY_LOOKBACK_SECONDS,
    maxRetries: env.THREADS_MAX_RETRIES,
  };

  const x: XConfig = {
    enabled: env.X_ENABLED,
    bearerToken: env.X_BEARER_TOKEN,
    apiBaseUrl: env.X_API_BASE_URL,
    streamConnectTimeoutMs: env.X_STREAM_CONNECT_TIMEOUT_MS,
    streamIdleTimeoutMs: env.X_STREAM_IDLE_TIMEOUT_MS,
    streamMaxEventBytes: env.X_STREAM_MAX_EVENT_BYTES,
    reconnectMinMs: env.X_RECONNECT_MIN_MS,
    reconnectMaxMs: env.X_RECONNECT_MAX_MS,
    ruleReconcileOnStart: env.X_RULE_RECONCILE_ON_START,
    ruleNamespace: env.X_RULE_NAMESPACE,
    maxActiveRules: env.X_MAX_ACTIVE_RULES,
    maxRuleLength: env.X_MAX_RULE_LENGTH,
    dailyPostReadSoftLimit: env.X_DAILY_POST_READ_SOFT_LIMIT,
    dailyPostReadHardLimit: env.X_DAILY_POST_READ_HARD_LIMIT,
    monthlyPostReadSoftLimit: env.X_MONTHLY_POST_READ_SOFT_LIMIT,
    monthlyPostReadHardLimit: env.X_MONTHLY_POST_READ_HARD_LIMIT,
    costGuardEnabled: env.X_COST_GUARD_ENABLED,
    includeReplies: env.X_INCLUDE_REPLIES,
    includeRetweets: env.X_INCLUDE_RETWEETS,
    languageMode: env.X_LANGUAGE_MODE,
  };
  if (x.enabled) {
    if (x.bearerToken.length < 10) {
      throw new ConfigError('CONFIG_INVALID', 'X_BEARER_TOKEN is required when X_ENABLED=true');
    }
    const base = new URL(x.apiBaseUrl);
    if (base.protocol !== 'https:') {
      throw new ConfigError('CONFIG_INVALID', 'X_API_BASE_URL must use HTTPS');
    }
    if (!/^[a-z][a-z0-9_-]{1,31}$/i.test(x.ruleNamespace)) {
      throw new ConfigError('CONFIG_INVALID', 'X_RULE_NAMESPACE must be 2-32 safe identifier characters');
    }
    if (x.reconnectMinMs > x.reconnectMaxMs) {
      throw new ConfigError('CONFIG_INVALID', 'X_RECONNECT_MIN_MS must be <= X_RECONNECT_MAX_MS');
    }
    if (x.maxActiveRules < 1 || x.maxActiveRules > 1000) {
      throw new ConfigError('CONFIG_INVALID', 'X_MAX_ACTIVE_RULES must be between 1 and 1000');
    }
    if (x.maxRuleLength < 128 || x.maxRuleLength > 1024) {
      throw new ConfigError('CONFIG_INVALID', 'X_MAX_RULE_LENGTH must be between 128 and 1024');
    }
    if (x.dailyPostReadSoftLimit > x.dailyPostReadHardLimit) {
      throw new ConfigError('CONFIG_INVALID', 'X_DAILY_POST_READ_SOFT_LIMIT must be <= hard limit');
    }
    if (x.monthlyPostReadSoftLimit > x.monthlyPostReadHardLimit) {
      throw new ConfigError('CONFIG_INVALID', 'X_MONTHLY_POST_READ_SOFT_LIMIT must be <= hard limit');
    }
  }

  // Bluesky connector — public Jetstream, no credential required; fail fast on bad config.
  const bluesky: BlueskyConfig = {
    enabled: env.BLUESKY_ENABLED,
    jetstreamUrls: parseUrlList(env.BLUESKY_JETSTREAM_URLS),
    reconnectMinMs: env.BLUESKY_RECONNECT_MIN_MS,
    reconnectMaxMs: env.BLUESKY_RECONNECT_MAX_MS,
    idleTimeoutMs: env.BLUESKY_IDLE_TIMEOUT_MS,
    connectTimeoutMs: env.BLUESKY_CONNECT_TIMEOUT_MS,
    cursorOverlapUs: env.BLUESKY_CURSOR_OVERLAP_US,
    maxEventBytes: env.BLUESKY_MAX_EVENT_BYTES,
  };
  if (bluesky.enabled && bluesky.jetstreamUrls.length === 0) {
    throw new ConfigError('CONFIG_INVALID', 'BLUESKY_JETSTREAM_URLS must contain at least one URL when BLUESKY_ENABLED=true');
  }

  // Mastodon connector — multi-instance; credentials live inside MASTODON_INSTANCES_JSON.
  let mastodonInstances: MastodonInstance[] = [];
  let mastodonParseError: string | null = null;
  try {
    mastodonInstances = parseMastodonInstancesJson(env.MASTODON_INSTANCES_JSON);
  } catch (err) {
    mastodonParseError = err instanceof Error ? err.message : String(err);
  }
  if (env.MASTODON_ENABLED && mastodonParseError) {
    throw new ConfigError('CONFIG_INVALID', `MASTODON_INSTANCES_JSON is invalid: ${mastodonParseError}`);
  }
  const enabledInstances = mastodonInstances.filter((i) => i.enabled);
  if (env.MASTODON_ENABLED && enabledInstances.length === 0) {
    throw new ConfigError('CONFIG_INVALID', 'MASTODON_ENABLED=true requires at least one enabled instance in MASTODON_INSTANCES_JSON');
  }
  if (env.MASTODON_ENABLED) {
    const ids = new Set<string>();
    for (const inst of mastodonInstances) {
      if (ids.has(inst.id)) {
        throw new ConfigError('CONFIG_INVALID', `Duplicate Mastodon instance id: ${inst.id}`);
      }
      ids.add(inst.id);
      const allowedHosts = ['localhost', '127.0.0.1'];
      try {
        const host = new URL(inst.baseUrl).hostname;
        if (
          env.NODE_ENV === 'production' &&
          !inst.baseUrl.startsWith('https://') &&
          !allowedHosts.includes(host)
        ) {
          throw new ConfigError(
            'CONFIG_INVALID',
            `Mastodon instance ${inst.id} must use HTTPS in production: ${inst.baseUrl}`,
          );
        }
      } catch {
        throw new ConfigError('CONFIG_INVALID', `Mastodon instance ${inst.id} has an invalid baseUrl`);
      }
    }
  }

  const mastodon: MastodonConfig = {
    enabled: env.MASTODON_ENABLED,
    instances: mastodonInstances,
    connectTimeoutMs: env.MASTODON_CONNECT_TIMEOUT_MS,
    idleTimeoutMs: env.MASTODON_IDLE_TIMEOUT_MS,
    reconnectMinMs: env.MASTODON_RECONNECT_MIN_MS,
    reconnectMaxMs: env.MASTODON_RECONNECT_MAX_MS,
    maxEventBytes: env.MASTODON_MAX_EVENT_BYTES,
    includeReblogs: env.MASTODON_INCLUDE_REBLOGS,
  };

  // Telegram community source — separate bot token from the alert bot.
  let telegramSourceChats: TelegramSourceChat[] = [];
  let telegramSourceParseError: string | null = null;
  try {
    telegramSourceChats = parseTelegramSourceChatsJson(env.TELEGRAM_SOURCE_ALLOWED_CHATS_JSON);
  } catch (err) {
    telegramSourceParseError = err instanceof Error ? err.message : String(err);
  }
  if (env.TELEGRAM_SOURCE_ENABLED && telegramSourceParseError) {
    throw new ConfigError(
      'CONFIG_INVALID',
      `TELEGRAM_SOURCE_ALLOWED_CHATS_JSON is invalid: ${telegramSourceParseError}`,
    );
  }
  const enabledTelegramChats = telegramSourceChats.filter((c) => c.enabled);
  if (env.TELEGRAM_SOURCE_ENABLED) {
    if (env.TELEGRAM_SOURCE_BOT_TOKEN.length < 10) {
      throw new ConfigError(
        'CONFIG_INVALID',
        'TELEGRAM_SOURCE_BOT_TOKEN is required when TELEGRAM_SOURCE_ENABLED=true',
      );
    }
    if (env.TELEGRAM_SOURCE_WEBHOOK_SECRET.length < 8) {
      throw new ConfigError(
        'CONFIG_INVALID',
        'TELEGRAM_SOURCE_WEBHOOK_SECRET must be at least 8 characters when TELEGRAM_SOURCE_ENABLED=true',
      );
    }
    if (enabledTelegramChats.length === 0) {
      throw new ConfigError(
        'CONFIG_INVALID',
        'TELEGRAM_SOURCE_ENABLED=true requires at least one enabled chat in TELEGRAM_SOURCE_ALLOWED_CHATS_JSON',
      );
    }
    const chatIds = new Set<string>();
    for (const chat of telegramSourceChats) {
      if (chatIds.has(chat.chatId)) {
        throw new ConfigError(
          'CONFIG_INVALID',
          `Duplicate Telegram source chatId: ${chat.chatId}`,
        );
      }
      chatIds.add(chat.chatId);
    }
  }
  const telegramSource: TelegramSourceConfig = {
    enabled: env.TELEGRAM_SOURCE_ENABLED,
    botToken: env.TELEGRAM_SOURCE_BOT_TOKEN,
    webhookSecret: env.TELEGRAM_SOURCE_WEBHOOK_SECRET,
    webhookPathSecret: env.TELEGRAM_SOURCE_WEBHOOK_PATH_SECRET,
    allowedChats: telegramSourceChats,
    includeGroups: env.TELEGRAM_SOURCE_INCLUDE_GROUPS,
    includeSupergroups: env.TELEGRAM_SOURCE_INCLUDE_SUPERGROUPS,
    includeChannels: env.TELEGRAM_SOURCE_INCLUDE_CHANNELS,
    includeBotMessages: env.TELEGRAM_SOURCE_INCLUDE_BOT_MESSAGES,
    includeEditedMessages: env.TELEGRAM_SOURCE_INCLUDE_EDITED_MESSAGES,
    maxTextLength: env.TELEGRAM_SOURCE_MAX_TEXT_LENGTH,
  };

  // Discord community source — official Gateway bot.
  let discordGuilds: DiscordAllowedGuild[] = [];
  let discordParseError: string | null = null;
  try {
    discordGuilds = parseDiscordAllowedGuildsJson(env.DISCORD_ALLOWED_GUILDS_JSON);
  } catch (err) {
    discordParseError = err instanceof Error ? err.message : String(err);
  }
  if (env.DISCORD_ENABLED && discordParseError) {
    throw new ConfigError(
      'CONFIG_INVALID',
      `DISCORD_ALLOWED_GUILDS_JSON is invalid: ${discordParseError}`,
    );
  }
  const enabledDiscordGuilds = discordGuilds.filter((g) => g.enabled);
  if (env.DISCORD_ENABLED) {
    if (env.DISCORD_BOT_TOKEN.length < 10) {
      throw new ConfigError(
        'CONFIG_INVALID',
        'DISCORD_BOT_TOKEN is required when DISCORD_ENABLED=true',
      );
    }
    if (enabledDiscordGuilds.length === 0) {
      throw new ConfigError(
        'CONFIG_INVALID',
        'DISCORD_ENABLED=true requires at least one enabled guild in DISCORD_ALLOWED_GUILDS_JSON',
      );
    }
    const guildIds = new Set<string>();
    for (const guild of discordGuilds) {
      if (guildIds.has(guild.guildId)) {
        throw new ConfigError(
          'CONFIG_INVALID',
          `Duplicate Discord guildId: ${guild.guildId}`,
        );
      }
      guildIds.add(guild.guildId);
    }
  }
  const discord: DiscordConfig = {
    enabled: env.DISCORD_ENABLED,
    botToken: env.DISCORD_BOT_TOKEN,
    allowedGuilds: discordGuilds,
    messageContentIntent: env.DISCORD_MESSAGE_CONTENT_INTENT,
    includeBotMessages: env.DISCORD_INCLUDE_BOT_MESSAGES,
    includeWebhookMessages: env.DISCORD_INCLUDE_WEBHOOK_MESSAGES,
    includeMessageUpdates: env.DISCORD_INCLUDE_MESSAGE_UPDATES,
    includeThreads: env.DISCORD_INCLUDE_THREADS,
    gatewayConnectTimeoutMs: env.DISCORD_GATEWAY_CONNECT_TIMEOUT_MS,
    gatewayIdleTimeoutMs: env.DISCORD_GATEWAY_IDLE_TIMEOUT_MS,
    reconnectMinMs: env.DISCORD_RECONNECT_MIN_MS,
    reconnectMaxMs: env.DISCORD_RECONNECT_MAX_MS,
    maxEventBytes: env.DISCORD_MAX_EVENT_BYTES,
    maxInflightMessages: env.DISCORD_MAX_INFLIGHT_MESSAGES,
  };

  // Android bridge — Facebook notification ingestion from companion devices.
  let facebookPackages: string[] = ['com.facebook.katana', 'com.facebook.lite'];
  try {
    const parsedPkgs: unknown = JSON.parse(env.ANDROID_BRIDGE_FACEBOOK_PACKAGES_JSON);
    if (Array.isArray(parsedPkgs) && parsedPkgs.length > 0) {
      facebookPackages = parsedPkgs.filter((p): p is string => typeof p === 'string' && p.length > 0);
    }
  } catch {
    // fall through to defaults
  }
  if (env.ANDROID_BRIDGE_ENABLED && env.ANDROID_BRIDGE_AUTH_TOKEN.length < 16) {
    throw new ConfigError(
      'CONFIG_INVALID',
      'ANDROID_BRIDGE_AUTH_TOKEN must be at least 16 characters when ANDROID_BRIDGE_ENABLED=true',
    );
  }
  const androidBridge: AndroidBridgeConfig = {
    enabled: env.ANDROID_BRIDGE_ENABLED,
    authToken: env.ANDROID_BRIDGE_AUTH_TOKEN,
    requestTimeoutMs: env.ANDROID_BRIDGE_REQUEST_TIMEOUT_MS,
    maxBodyKb: env.ANDROID_BRIDGE_MAX_BODY_KB,
    rateLimitPerMin: env.ANDROID_BRIDGE_RATE_LIMIT_PER_MIN,
    pairingTtlSeconds: env.ANDROID_BRIDGE_PAIRING_TTL_SECONDS,
    timestampSkewSeconds: env.ANDROID_BRIDGE_TIMESTAMP_SKEW_SECONDS,
    facebookPackages,
  };

  // AI enrichment — async, never blocks first alert.
  if (env.ENRICHMENT_ENABLED && env.ENRICHMENT_PROVIDER === 'openai' && env.ENRICHMENT_API_KEY.length < 10) {
    throw new ConfigError(
      'CONFIG_INVALID',
      'ENRICHMENT_API_KEY is required when ENRICHMENT_ENABLED=true and ENRICHMENT_PROVIDER=openai',
    );
  }
  const enrichment: EnrichmentConfig = {
    enabled: env.ENRICHMENT_ENABLED,
    provider: env.ENRICHMENT_PROVIDER,
    model: env.ENRICHMENT_MODEL,
    apiKey: env.ENRICHMENT_API_KEY,
    timeoutMs: env.ENRICHMENT_TIMEOUT_MS,
    maxConcurrency: env.ENRICHMENT_MAX_CONCURRENCY,
    dailyCostLimitUsd: env.ENRICHMENT_DAILY_COST_LIMIT_USD,
    monthlyCostLimitUsd: env.ENRICHMENT_MONTHLY_COST_LIMIT_USD,
    maxRequestsPerDay: env.ENRICHMENT_MAX_REQUESTS_PER_DAY,
    minBand: env.ENRICHMENT_MIN_BAND,
  };

  // RSS/Atom secondary connector — only approved public feeds
  let rssFeeds: RssFeedConfigEntry[] = [];
  if (env.RSS_FEEDS_JSON) {
    try {
      const parsed = JSON.parse(env.RSS_FEEDS_JSON) as unknown[];
      rssFeeds = parsed.map((f) => ({
        feedId: String((f as Record<string, unknown>)['feedId'] ?? ''),
        url: String((f as Record<string, unknown>)['url'] ?? ''),
        enabled: Boolean((f as Record<string, unknown>)['enabled'] ?? true),
        pollIntervalMs: Number((f as Record<string, unknown>)['pollIntervalMs'] ?? 300000),
        ...((f as Record<string, unknown>)['category'] ? { category: String((f as Record<string, unknown>)['category']) } : {}),
        priority: ((f as Record<string, unknown>)['priority'] ?? 'normal') as 'high' | 'normal' | 'low',
        accessBasis: String((f as Record<string, unknown>)['accessBasis'] ?? 'public_rss_feed'),
        ...((f as Record<string, unknown>)['accessReviewedAt'] ? { accessReviewedAt: String((f as Record<string, unknown>)['accessReviewedAt']) } : {}),
      }));
    } catch {
      throw new ConfigError('CONFIG_INVALID', 'RSS_FEEDS_JSON is not valid JSON');
    }
  }
  const rss: RssConfig = {
    enabled: env.RSS_ENABLED,
    feeds: rssFeeds,
    pollIntervalMs: env.RSS_POLL_INTERVAL_MS,
  };

  if (env.FB_BROWSER_ENABLED && env.FB_BROWSER_WEBHOOK_SECRET.length < 16) {
    throw new ConfigError(
      'CONFIG_INVALID',
      'FB_BROWSER_WEBHOOK_SECRET must be at least 16 characters when FB_BROWSER_ENABLED=true',
    );
  }
  const fbBrowser: FbBrowserConfig = {
    enabled: env.FB_BROWSER_ENABLED,
    crawlerBaseUrl: env.FB_BROWSER_CRAWLER_BASE_URL,
    crawlIntervalMs: env.FB_BROWSER_CRAWL_INTERVAL_MS,
    webhookSecret: env.FB_BROWSER_WEBHOOK_SECRET,
  };

  // ATS connector — public job board APIs (Greenhouse, Lever, Ashby).
  let atsCompanies: AtsCompany[] = [];
  let atsParseError: string | null = null;
  try {
    atsCompanies = parseAtsCompaniesJson(env.ATS_COMPANIES_JSON);
  } catch (err) {
    atsParseError = err instanceof Error ? err.message : String(err);
  }
  if (env.ATS_ENABLED && atsParseError) {
    throw new ConfigError('CONFIG_INVALID', `ATS_COMPANIES_JSON is invalid: ${atsParseError}`);
  }
  const enabledAtsCompanies = atsCompanies.filter((c) => c.slug.length > 0);
  if (env.ATS_ENABLED && enabledAtsCompanies.length === 0) {
    throw new ConfigError('CONFIG_INVALID', 'ATS_ENABLED=true requires at least one company in ATS_COMPANIES_JSON');
  }
  const ats: AtsConfig = {
    enabled: env.ATS_ENABLED,
    companies: atsCompanies,
    pollIntervalMs: env.ATS_POLL_INTERVAL_MS,
    requestTimeoutMs: env.ATS_REQUEST_TIMEOUT_MS,
  };

  // Job boards connector — public key-free APIs (Remotive, RemoteOK, HackerNews).
  let jobboardsSources: JobBoardsSourceConfig[] = [];
  let jobboardsParseError: string | null = null;
  try {
    jobboardsSources = parseJobBoardsSourcesJson(env.JOBBOARDS_SOURCES_JSON);
  } catch (err) {
    jobboardsParseError = err instanceof Error ? err.message : String(err);
  }
  if (env.JOBBOARDS_ENABLED && jobboardsParseError) {
    throw new ConfigError('CONFIG_INVALID', `JOBBOARDS_SOURCES_JSON is invalid: ${jobboardsParseError}`);
  }
  const enabledJobBoardSources = jobboardsSources.filter((s) => s.enabled);
  if (env.JOBBOARDS_ENABLED && enabledJobBoardSources.length === 0) {
    throw new ConfigError('CONFIG_INVALID', 'JOBBOARDS_ENABLED=true requires at least one enabled source in JOBBOARDS_SOURCES_JSON');
  }
  if (env.JOBBOARDS_ENABLED && jobboardsSources.some((s) => s.provider === 'hackernews' && s.enabled) ) {
    // HackerNews queries must be non-empty when provided explicitly.
    for (const s of jobboardsSources) {
      if (s.provider === 'hackernews' && s.query !== undefined && s.query.trim().length === 0) {
        throw new ConfigError('CONFIG_INVALID', 'JOBBOARDS_SOURCES_JSON: hackernews query cannot be an empty string');
      }
    }
  }
  const jobboards: JobBoardsConfig = {
    enabled: env.JOBBOARDS_ENABLED,
    sources: jobboardsSources,
    pollIntervalMs: env.JOBBOARDS_POLL_INTERVAL_MS,
    requestTimeoutMs: env.JOBBOARDS_REQUEST_TIMEOUT_MS,
  };

  // Reddit connector — official OAuth API; OFF until dated terms review passes.
  let redditSubreddits: RedditSubredditConfig[] = [];
  let redditParseError: string | null = null;
  try {
    redditSubreddits = parseRedditSubredditsJson(env.REDDIT_SUBREDDITS_JSON);
  } catch (err) {
    redditParseError = err instanceof Error ? err.message : String(err);
  }
  if (env.REDDIT_ENABLED && redditParseError) {
    throw new ConfigError('CONFIG_INVALID', `REDDIT_SUBREDDITS_JSON is invalid: ${redditParseError}`);
  }
  if (env.REDDIT_ENABLED) {
    if (env.REDDIT_CLIENT_ID.length < 5 || env.REDDIT_CLIENT_SECRET.length < 10) {
      throw new ConfigError(
        'CONFIG_INVALID',
        'REDDIT_CLIENT_ID and REDDIT_CLIENT_SECRET are required when REDDIT_ENABLED=true',
      );
    }
    if (redditSubreddits.filter((s) => s.enabled).length === 0) {
      throw new ConfigError('CONFIG_INVALID', 'REDDIT_ENABLED=true requires at least one enabled subreddit in REDDIT_SUBREDDITS_JSON');
    }
    const names = new Set<string>();
    for (const s of redditSubreddits) {
      if (!/^[A-Za-z0-9][A-Za-z0-9_]{1,20}$/.test(s.name)) {
        throw new ConfigError('CONFIG_INVALID', `REDDIT_SUBREDDITS_JSON contains invalid subreddit name: ${s.name}`);
      }
      if (names.has(s.name.toLowerCase())) {
        throw new ConfigError('CONFIG_INVALID', `Duplicate subreddit name: ${s.name}`);
      }
      names.add(s.name.toLowerCase());
    }
  }
  const reddit: RedditConfig = {
    enabled: env.REDDIT_ENABLED,
    clientId: env.REDDIT_CLIENT_ID,
    clientSecret: env.REDDIT_CLIENT_SECRET,
    userAgent: env.REDDIT_USER_AGENT,
    subreddits: redditSubreddits,
    pollIntervalMs: env.REDDIT_POLL_INTERVAL_MS,
    requestTimeoutMs: env.REDDIT_REQUEST_TIMEOUT_MS,
  };

  // JobSpy sidecar — scrapes boards without public APIs via the Python service.
  let jobspySearches: JobSpySearchConfig[] = [];
  let jobspyParseError: string | null = null;
  try {
    jobspySearches = parseJobSpySearchesJson(env.JOBSPY_SEARCHES_JSON);
  } catch (err) {
    jobspyParseError = err instanceof Error ? err.message : String(err);
  }
  if (env.JOBSPY_ENABLED && jobspyParseError) {
    throw new ConfigError('CONFIG_INVALID', `JOBSPY_SEARCHES_JSON is invalid: ${jobspyParseError}`);
  }
  if (env.JOBSPY_ENABLED) {
    if (env.JOBSPY_POLL_INTERVAL_MS < 900000) {
      throw new ConfigError(
        'CONFIG_INVALID',
        'JOBSPY_POLL_INTERVAL_MS must be >= 900000 (15 min) to keep scraping volumes low and reduce ToS risk',
      );
    }
    if (jobspySearches.filter((s) => s.sites.length > 0).length === 0) {
      throw new ConfigError('CONFIG_INVALID', 'JOBSPY_ENABLED=true requires at least one search with sites in JOBSPY_SEARCHES_JSON');
    }
    for (const s of jobspySearches) {
      for (const site of s.sites) {
        if (!JOBSPY_SITES.includes(site as never)) {
          throw new ConfigError('CONFIG_INVALID', `JOBSPY_SEARCHES_JSON contains unsupported site: ${site}`);
        }
      }
    }
  }
  const jobspy: JobSpyConfig = {
    enabled: env.JOBSPY_ENABLED,
    serviceUrl: env.JOBSPY_SERVICE_URL,
    searches: jobspySearches,
    pollIntervalMs: env.JOBSPY_POLL_INTERVAL_MS,
    requestTimeoutMs: env.JOBSPY_REQUEST_TIMEOUT_MS,
  };

  return {
    env,
    telegram,
    threads,
    bluesky,
    mastodon,
    x,
    telegramSource,
    discord,
    androidBridge,
    enrichment,
    rss,
    fbBrowser,
    ats,
    jobboards,
    reddit,
    jobspy,
    allowedOrigins: parseUrlList(env.ALLOWED_ORIGINS),
    isProduction: env.NODE_ENV === 'production',
  };
}

const JOBSPY_SITES = ['indeed', 'glassdoor', 'zip_recruiter', 'google', 'bayt', 'naukri'] as const;

const JOB_BOARD_PROVIDERS = [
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

function parseJobBoardsSourcesJson(raw: string): JobBoardsSourceConfig[] {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '[]') return [];
  const parsed: unknown = JSON.parse(trimmed);
  const arr = Array.isArray(parsed) ? parsed : [parsed];
  return arr.map((item, idx) => {
    const obj = item as Record<string, unknown>;
    const provider = obj['provider'];
    if (typeof provider !== 'string' || !JOB_BOARD_PROVIDERS.includes(provider as never)) {
      throw new Error(`sources[${idx}]: provider must be one of ${JOB_BOARD_PROVIDERS.join(', ')}`);
    }
    const query = obj['query'];
    if (query !== undefined && typeof query !== 'string') {
      throw new Error(`sources[${idx}]: query must be a string`);
    }
    const company = obj['company'];
    if (company !== undefined && typeof company !== 'string') {
      throw new Error(`sources[${idx}]: company must be a string`);
    }
    const mcfSearch = obj['mcfSearch'];
    if (mcfSearch !== undefined && typeof mcfSearch !== 'string') {
      throw new Error(`sources[${idx}]: mcfSearch must be a string`);
    }
    if ((provider === 'smartrecruiters' || provider === 'workable') && typeof company !== 'string') {
      throw new Error(`sources[${idx}]: ${provider} requires a "company" identifier`);
    }
    if (provider === 'mycareersfuture' && typeof mcfSearch !== 'string') {
      throw new Error(`sources[${idx}]: mycareersfuture requires a "mcfSearch" keyword`);
    }
    return {
      provider: provider as JobBoardsSourceConfig['provider'],
      ...(typeof obj['name'] === 'string' ? { name: obj['name'] as string } : {}),
      ...(typeof query === 'string' ? { query } : {}),
      ...(typeof company === 'string' ? { company } : {}),
      ...(typeof mcfSearch === 'string' ? { mcfSearch } : {}),
      enabled: obj['enabled'] === undefined ? true : Boolean(obj['enabled']),
    };
  });
}

function parseRedditSubredditsJson(raw: string): RedditSubredditConfig[] {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '[]') return [];
  const parsed: unknown = JSON.parse(trimmed);
  const arr = Array.isArray(parsed) ? parsed : [parsed];
  return arr.map((item, idx) => {
    const obj = item as Record<string, unknown>;
    const name = obj['name'];
    if (typeof name !== 'string' || name.length === 0) {
      throw new Error(`subreddits[${idx}]: name must be a non-empty string`);
    }
    return {
      name,
      enabled: obj['enabled'] === undefined ? true : Boolean(obj['enabled']),
    };
  });
}

function parseJobSpySearchesJson(raw: string): JobSpySearchConfig[] {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '[]') return [];
  const parsed: unknown = JSON.parse(trimmed);
  const arr = Array.isArray(parsed) ? parsed : [parsed];
  if (arr.length > 10) {
    throw new Error('at most 10 searches are allowed per cycle');
  }
  return arr.map((item, idx) => {
    const obj = item as Record<string, unknown>;
    const term = obj['term'];
    if (typeof term !== 'string' || term.trim().length === 0 || term.length > 200) {
      throw new Error(`searches[${idx}]: term must be a non-empty string (max 200 chars)`);
    }
    const rawSites = obj['sites'];
    if (!Array.isArray(rawSites)) {
      throw new Error(`searches[${idx}]: sites must be an array`);
    }
    const location = obj['location'];
    if (location !== undefined && typeof location !== 'string') {
      throw new Error(`searches[${idx}]: location must be a string`);
    }
    const country = obj['country_indeed'];
    if (country !== undefined && typeof country !== 'string') {
      throw new Error(`searches[${idx}]: country_indeed must be a string`);
    }
    const resultsWanted = obj['results_wanted'];
    if (resultsWanted !== undefined && (typeof resultsWanted !== 'number' || resultsWanted < 1 || resultsWanted > 50)) {
      throw new Error(`searches[${idx}]: results_wanted must be between 1 and 50`);
    }
    const hoursOld = obj['hours_old'];
    if (hoursOld !== undefined && (typeof hoursOld !== 'number' || hoursOld < 1 || hoursOld > 336)) {
      throw new Error(`searches[${idx}]: hours_old must be between 1 and 336`);
    }
    return {
      term: term.trim(),
      ...(typeof location === 'string' && location.length > 0 ? { location } : {}),
      ...(typeof country === 'string' ? { country_indeed: country } : {}),
      sites: rawSites.filter((s): s is string => typeof s === 'string'),
      ...(typeof resultsWanted === 'number' ? { results_wanted: resultsWanted } : {}),
      ...(typeof hoursOld === 'number' ? { hours_old: hoursOld } : {}),
      ...(obj['is_remote'] === true ? { is_remote: true } : {}),
    };
  });
}

export class ConfigError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'ConfigError';
    this.code = code;
  }
}

/** Names of env vars whose values are secret and must never be logged. */
export const SECRET_ENV_NAMES: readonly string[] = [
  'TELEGRAM_BOT_TOKEN',
  'TELEGRAM_WEBHOOK_SECRET',
  'TELEGRAM_SOURCE_BOT_TOKEN',
  'TELEGRAM_SOURCE_WEBHOOK_SECRET',
  'TELEGRAM_SOURCE_WEBHOOK_PATH_SECRET',
  'TELEGRAM_SOURCE_ALLOWED_CHATS_JSON',
  'SESSION_SECRET',
  'THREADS_APP_SECRET',
  'THREADS_ACCESS_TOKEN',
  'X_BEARER_TOKEN',
  'Authorization',
  'MASTODON_ACCESS_TOKEN',
  'MASTODON_INSTANCES_JSON',
  'DISCORD_BOT_TOKEN',
  'DISCORD_ALLOWED_GUILDS_JSON',
  'ENRICHMENT_API_KEY',
  'FB_BROWSER_WEBHOOK_SECRET',
  'DATABASE_URL',
  'VALKEY_URL',
  'ATS_COMPANIES_JSON',
  'REDDIT_CLIENT_SECRET',
];

/** Names of env vars that hold secrets but are required to validate Threads config. */
export const THREADS_SECRET_ENV_NAMES: readonly string[] = [
  'THREADS_ACCESS_TOKEN',
  'THREADS_APP_SECRET',
];

/** Names of env vars that hold secrets for ATS config. */
export const ATS_SECRET_ENV_NAMES: readonly string[] = [];

export function redactEnv(input: Record<string, string | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(input)) {
    if (!v || v.length === 0) {
      out[k] = v ?? '';
      continue;
    }
    if (!SECRET_ENV_NAMES.includes(k)) {
      out[k] = v;
      continue;
    }
    if (k === 'MASTODON_INSTANCES_JSON') {
      out[k] = redactMastodonInstancesJson(v);
      continue;
    }
    if (k === 'TELEGRAM_SOURCE_ALLOWED_CHATS_JSON' || k === 'DISCORD_ALLOWED_GUILDS_JSON') {
      // These contain only operator-defined chat/guild IDs and labels, no
      // credentials. They are not redacted; IDs are not secrets.
      out[k] = v;
      continue;
    }
    if (k === 'ATS_COMPANIES_JSON') {
      // ATS config contains only public company slugs and ATS provider names,
      // no credentials. Not redacted; this is public job board metadata.
      out[k] = v;
      continue;
    }
    out[k] = '[REDACTED]';
  }
  return out;
}

function redactMastodonInstancesJson(raw: string): string {
  try {
    const parsed: unknown = JSON.parse(raw);
    const arr = Array.isArray(parsed) ? parsed : [parsed];
    const redacted = arr.map((item) => {
      if (typeof item !== 'object' || item === null) return item;
      return { ...(item as Record<string, unknown>), accessToken: '[REDACTED]' };
    });
    return JSON.stringify(redacted);
  } catch {
    return '[REDACTED]';
  }
}
