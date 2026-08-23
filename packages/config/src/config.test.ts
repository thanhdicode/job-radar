import { describe, it, expect } from 'vitest';
import { parseConfig, redactEnv, ConfigError } from './config.js';

describe('parseConfig', () => {
  it('parses valid config with defaults', () => {
    const cfg = parseConfig({
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
      VALKEY_URL: 'redis://localhost:6379/0',
    });
    expect(cfg.env.DATABASE_URL).toBe('postgresql://user:pass@localhost:5432/db');
    expect(cfg.env.LOG_LEVEL).toBe('info');
    expect(cfg.env.DATABASE_POOL_MAX).toBe(20);
    expect(cfg.telegram.enabled).toBe(false);
  });

  it('throws on missing DATABASE_URL', () => {
    expect(() => parseConfig({ VALKEY_URL: 'redis://localhost:6379/0' })).toThrow(ConfigError);
  });

  it('detects telegram enabled when token present', () => {
    const cfg = parseConfig({
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
      VALKEY_URL: 'redis://localhost:6379/0',
      TELEGRAM_BOT_TOKEN: 'test-token-value',
      TELEGRAM_ALERT_CHAT_ID: '-100123',
    });
    expect(cfg.telegram.enabled).toBe(true);
  });
});

describe('parseConfig — Threads', () => {
  it('allows startup with Threads disabled and no token', () => {
    const cfg = parseConfig({
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
      VALKEY_URL: 'redis://localhost:6379/0',
      THREADS_ENABLED: 'false',
    });
    expect(cfg.threads.enabled).toBe(false);
    expect(cfg.threads.accessToken).toBe('');
  });

  it('applies Threads config defaults', () => {
    const cfg = parseConfig({
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
      VALKEY_URL: 'redis://localhost:6379/0',
    });
    expect(cfg.threads.apiBaseUrl).toBe('https://graph.threads.net');
    expect(cfg.threads.apiVersion).toBe('v1.0');
    expect(cfg.threads.searchIntervalMs).toBe(60000);
    expect(cfg.threads.searchLimit).toBe(25);
    expect(cfg.threads.maxConcurrentQueries).toBe(2);
    expect(cfg.threads.requestTimeoutMs).toBe(10000);
    expect(cfg.threads.queryLookbackSeconds).toBe(300);
  });

  it('fails fast when Threads enabled but token missing', () => {
    expect(() =>
      parseConfig({
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
        VALKEY_URL: 'redis://localhost:6379/0',
        THREADS_ENABLED: 'true',
      }),
    ).toThrow(/THREADS_ACCESS_TOKEN/);
  });

  it('fails fast when Threads enabled but token too short', () => {
    expect(() =>
      parseConfig({
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
        VALKEY_URL: 'redis://localhost:6379/0',
        THREADS_ENABLED: 'true',
        THREADS_ACCESS_TOKEN: 'short',
      }),
    ).toThrow(/THREADS_ACCESS_TOKEN/);
  });

  it('fails fast when THREADS_SEARCH_LIMIT out of range', () => {
    expect(() =>
      parseConfig({
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
        VALKEY_URL: 'redis://localhost:6379/0',
        THREADS_ENABLED: 'true',
        THREADS_ACCESS_TOKEN: 'valid-token-123456',
        THREADS_SEARCH_LIMIT: '0',
      }),
    ).toThrow(/THREADS_SEARCH_LIMIT/);
  });

  it('fails fast when THREADS_SEARCH_INTERVAL_MS too small', () => {
    expect(() =>
      parseConfig({
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
        VALKEY_URL: 'redis://localhost:6379/0',
        THREADS_ENABLED: 'true',
        THREADS_ACCESS_TOKEN: 'valid-token-123456',
        THREADS_SEARCH_INTERVAL_MS: '500',
      }),
    ).toThrow(/THREADS_SEARCH_INTERVAL_MS/);
  });

  it('parses a fully valid enabled Threads config', () => {
    const cfg = parseConfig({
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
      VALKEY_URL: 'redis://localhost:6379/0',
      THREADS_ENABLED: 'true',
      THREADS_ACCESS_TOKEN: 'valid-long-token-abc123',
      THREADS_API_BASE_URL: 'https://graph.threads.com',
      THREADS_API_VERSION: 'v1.0',
      THREADS_SEARCH_INTERVAL_MS: '30000',
      THREADS_SEARCH_LIMIT: '50',
      THREADS_MAX_CONCURRENT_QUERIES: '3',
      THREADS_REQUEST_TIMEOUT_MS: '8000',
      THREADS_QUERY_LOOKBACK_SECONDS: '120',
    });
    expect(cfg.threads.enabled).toBe(true);
    expect(cfg.threads.apiBaseUrl).toBe('https://graph.threads.com');
    expect(cfg.threads.searchIntervalMs).toBe(30000);
    expect(cfg.threads.searchLimit).toBe(50);
    expect(cfg.threads.maxConcurrentQueries).toBe(3);
  });
});

describe('parseConfig - X', () => {
  it('allows startup with X disabled and no token', () => {
    const cfg = parseConfig({
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
      VALKEY_URL: 'redis://localhost:6379/0',
      X_ENABLED: 'false',
    });
    expect(cfg.x.enabled).toBe(false);
    expect(cfg.x.bearerToken).toBe('');
  });

  it('fails when X is enabled without a bearer token', () => {
    expect(() =>
      parseConfig({
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
        VALKEY_URL: 'redis://localhost:6379/0',
        X_ENABLED: 'true',
      }),
    ).toThrow(/X_BEARER_TOKEN/);
  });

  it('validates HTTPS API URL and soft <= hard limits', () => {
    expect(() =>
      parseConfig({
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
        VALKEY_URL: 'redis://localhost:6379/0',
        X_ENABLED: 'true',
        X_BEARER_TOKEN: 'valid-x-token-value',
        X_API_BASE_URL: 'http://api.x.test',
      }),
    ).toThrow(/HTTPS/);

    expect(() =>
      parseConfig({
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
        VALKEY_URL: 'redis://localhost:6379/0',
        X_ENABLED: 'true',
        X_BEARER_TOKEN: 'valid-x-token-value',
        X_DAILY_POST_READ_SOFT_LIMIT: '20',
        X_DAILY_POST_READ_HARD_LIMIT: '10',
      }),
    ).toThrow(/SOFT/);
  });

  it('parses enabled X config', () => {
    const cfg = parseConfig({
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
      VALKEY_URL: 'redis://localhost:6379/0',
      X_ENABLED: 'true',
      X_BEARER_TOKEN: 'valid-x-token-value',
      X_RULE_NAMESPACE: 'jobradar',
      X_INCLUDE_RETWEETS: 'false',
      X_INCLUDE_REPLIES: 'true',
    });
    expect(cfg.x.enabled).toBe(true);
    expect(cfg.x.apiBaseUrl).toBe('https://api.x.com');
    expect(cfg.x.includeRetweets).toBe(false);
    expect(cfg.x.includeReplies).toBe(true);
  });
});

describe('parseConfig — Job Boards', () => {
  const BASE = {
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
    VALKEY_URL: 'redis://localhost:6379/0',
  };

  it('allows startup with jobboards disabled and default sources', () => {
    const cfg = parseConfig(BASE);
    expect(cfg.jobboards.enabled).toBe(false);
    expect(cfg.jobboards.sources.length).toBeGreaterThan(0);
  });

  it('parses enabled jobboards config with custom sources', () => {
    const cfg = parseConfig({
      ...BASE,
      JOBBOARDS_ENABLED: 'true',
      JOBBOARDS_SOURCES_JSON:
        '[{"provider":"remotive","enabled":true},{"provider":"hackernews","enabled":true,"query":"freelance developer"}]',
    });
    expect(cfg.jobboards.enabled).toBe(true);
    expect(cfg.jobboards.sources).toHaveLength(2);
    expect(cfg.jobboards.sources[1]!.query).toBe('freelance developer');
  });

  it('fails fast when jobboards enabled with invalid provider', () => {
    expect(() =>
      parseConfig({
        ...BASE,
        JOBBOARDS_ENABLED: 'true',
        JOBBOARDS_SOURCES_JSON: '[{"provider":"linkedin","enabled":true}]',
      }),
    ).toThrow(/provider must be one of/);
  });

  it('fails fast when jobboards enabled with all sources disabled', () => {
    expect(() =>
      parseConfig({
        ...BASE,
        JOBBOARDS_ENABLED: 'true',
        JOBBOARDS_SOURCES_JSON: '[{"provider":"remotive","enabled":false}]',
      }),
    ).toThrow(/at least one enabled source/);
  });
});

describe('parseConfig — Reddit', () => {
  const BASE = {
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
    VALKEY_URL: 'redis://localhost:6379/0',
  };

  it('allows startup with reddit disabled and no credentials', () => {
    const cfg = parseConfig(BASE);
    expect(cfg.reddit.enabled).toBe(false);
    expect(cfg.reddit.clientId).toBe('');
  });

  it('parses enabled reddit config', () => {
    const cfg = parseConfig({
      ...BASE,
      REDDIT_ENABLED: 'true',
      REDDIT_CLIENT_ID: 'my-client-id',
      REDDIT_CLIENT_SECRET: 'my-client-secret-value',
      REDDIT_SUBREDDITS_JSON: '[{"name":"forhire","enabled":true}]',
    });
    expect(cfg.reddit.enabled).toBe(true);
    expect(cfg.reddit.subreddits).toHaveLength(1);
    expect(cfg.reddit.userAgent).toContain('job-radar');
  });

  it('fails fast when reddit enabled without credentials', () => {
    expect(() =>
      parseConfig({ ...BASE, REDDIT_ENABLED: 'true' }),
    ).toThrow(/REDDIT_CLIENT_ID and REDDIT_CLIENT_SECRET are required/);
  });

  it('fails fast on invalid subreddit name', () => {
    expect(() =>
      parseConfig({
        ...BASE,
        REDDIT_ENABLED: 'true',
        REDDIT_CLIENT_ID: 'my-client-id',
        REDDIT_CLIENT_SECRET: 'my-client-secret-value',
        REDDIT_SUBREDDITS_JSON: '[{"name":"bad name!","enabled":true}]',
      }),
    ).toThrow(/invalid subreddit name/);
  });

  it('fails fast on duplicate subreddits', () => {
    expect(() =>
      parseConfig({
        ...BASE,
        REDDIT_ENABLED: 'true',
        REDDIT_CLIENT_ID: 'my-client-id',
        REDDIT_CLIENT_SECRET: 'my-client-secret-value',
        REDDIT_SUBREDDITS_JSON:
          '[{"name":"forhire","enabled":true},{"name":"ForHire","enabled":true}]',
      }),
    ).toThrow(/Duplicate subreddit/);
  });
});

describe('parseConfig — JobSpy', () => {
  const BASE = {
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
    VALKEY_URL: 'redis://localhost:6379/0',
  };

  it('allows startup with jobspy disabled', () => {
    const cfg = parseConfig(BASE);
    expect(cfg.jobspy.enabled).toBe(false);
    expect(cfg.jobspy.serviceUrl).toBe('http://localhost:8200');
  });

  it('parses enabled jobspy config', () => {
    const cfg = parseConfig({
      ...BASE,
      JOBSPY_ENABLED: 'true',
      JOBSPY_SEARCHES_JSON:
        '[{"term":"react contractor","sites":["indeed","glassdoor"],"is_remote":true,"results_wanted":20}]',
    });
    expect(cfg.jobspy.enabled).toBe(true);
    expect(cfg.jobspy.searches).toHaveLength(1);
    expect(cfg.jobspy.searches[0]!.term).toBe('react contractor');
    expect(cfg.jobspy.searches[0]!.sites).toEqual(['indeed', 'glassdoor']);
    expect(cfg.jobspy.searches[0]!.results_wanted).toBe(20);
  });

  it('fails fast when poll interval below 15 minutes (ToS risk guard)', () => {
    expect(() =>
      parseConfig({
        ...BASE,
        JOBSPY_ENABLED: 'true',
        JOBSPY_POLL_INTERVAL_MS: '60000',
      }),
    ).toThrow(/must be >= 900000/);
  });

  it('fails fast on unsupported site names', () => {
    expect(() =>
      parseConfig({
        ...BASE,
        JOBSPY_ENABLED: 'true',
        JOBSPY_SEARCHES_JSON: '[{"term":"dev","sites":["linkedin"]}]',
      }),
    ).toThrow(/unsupported site/);
  });

  it('fails fast on empty term', () => {
    expect(() =>
      parseConfig({
        ...BASE,
        JOBSPY_ENABLED: 'true',
        JOBSPY_SEARCHES_JSON: '[{"term":"","sites":["indeed"]}]',
      }),
    ).toThrow(/term must be a non-empty string/);
  });

  it('fails fast on results_wanted above cap', () => {
    expect(() =>
      parseConfig({
        ...BASE,
        JOBSPY_ENABLED: 'true',
        JOBSPY_SEARCHES_JSON: '[{"term":"dev","sites":["indeed"],"results_wanted":500}]',
      }),
    ).toThrow(/results_wanted must be between 1 and 50/);
  });
});

describe('redactEnv', () => {
  it('redacts secret values', () => {
    const redacted = redactEnv({
      DATABASE_URL: 'postgresql://user:secret@localhost/db',
      TELEGRAM_BOT_TOKEN: 'secret-token',
      THREADS_ACCESS_TOKEN: 'threads-secret-token',
      X_BEARER_TOKEN: 'x-secret-token',
      NODE_ENV: 'development',
    });
    expect(redacted['DATABASE_URL']).toBe('[REDACTED]');
    expect(redacted['TELEGRAM_BOT_TOKEN']).toBe('[REDACTED]');
    expect(redacted['THREADS_ACCESS_TOKEN']).toBe('[REDACTED]');
    expect(redacted['X_BEARER_TOKEN']).toBe('[REDACTED]');
    expect(redacted['NODE_ENV']).toBe('development');
  });
});

describe('parseConfig — Telegram source', () => {
  it('allows startup with Telegram source disabled and no token', () => {
    const cfg = parseConfig({
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
      VALKEY_URL: 'redis://localhost:6379/0',
      TELEGRAM_SOURCE_ENABLED: 'false',
    });
    expect(cfg.telegramSource.enabled).toBe(false);
    expect(cfg.telegramSource.botToken).toBe('');
    expect(cfg.telegramSource.allowedChats).toEqual([]);
  });

  it('fails when enabled but token missing', () => {
    expect(() =>
      parseConfig({
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
        VALKEY_URL: 'redis://localhost:6379/0',
        TELEGRAM_SOURCE_ENABLED: 'true',
        TELEGRAM_SOURCE_WEBHOOK_SECRET: 'longenoughsecret',
        TELEGRAM_SOURCE_ALLOWED_CHATS_JSON:
          '[{"chatId":"-100123","name":"test","enabled":true}]',
      }),
    ).toThrow(/TELEGRAM_SOURCE_BOT_TOKEN/);
  });

  it('fails when enabled but webhook secret too short', () => {
    expect(() =>
      parseConfig({
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
        VALKEY_URL: 'redis://localhost:6379/0',
        TELEGRAM_SOURCE_ENABLED: 'true',
        TELEGRAM_SOURCE_BOT_TOKEN: 'valid-source-bot-token',
        TELEGRAM_SOURCE_WEBHOOK_SECRET: 'short',
        TELEGRAM_SOURCE_ALLOWED_CHATS_JSON:
          '[{"chatId":"-100123","name":"test","enabled":true}]',
      }),
    ).toThrow(/WEBHOOK_SECRET/);
  });

  it('fails when enabled but no allowed chats', () => {
    expect(() =>
      parseConfig({
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
        VALKEY_URL: 'redis://localhost:6379/0',
        TELEGRAM_SOURCE_ENABLED: 'true',
        TELEGRAM_SOURCE_BOT_TOKEN: 'valid-source-bot-token',
        TELEGRAM_SOURCE_WEBHOOK_SECRET: 'longenoughsecret',
        TELEGRAM_SOURCE_ALLOWED_CHATS_JSON: '[]',
      }),
    ).toThrow(/at least one enabled chat/);
  });

  it('parses allowed chats and applies defaults', () => {
    const cfg = parseConfig({
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
      VALKEY_URL: 'redis://localhost:6379/0',
      TELEGRAM_SOURCE_ENABLED: 'true',
      TELEGRAM_SOURCE_BOT_TOKEN: 'valid-source-bot-token',
      TELEGRAM_SOURCE_WEBHOOK_SECRET: 'longenoughsecret',
      TELEGRAM_SOURCE_ALLOWED_CHATS_JSON:
        '[{"chatId":"-100123","name":"Freelancer VN","username":"freelancervn","enabled":true,"category":"vn-freelance","priority":"high"}]',
    });
    expect(cfg.telegramSource.enabled).toBe(true);
    expect(cfg.telegramSource.allowedChats).toHaveLength(1);
    expect(cfg.telegramSource.allowedChats[0]!.chatId).toBe('-100123');
    expect(cfg.telegramSource.allowedChats[0]!.priority).toBe('high');
    expect(cfg.telegramSource.includeGroups).toBe(true);
    expect(cfg.telegramSource.includeBotMessages).toBe(false);
  });

  it('rejects duplicate chat IDs', () => {
    expect(() =>
      parseConfig({
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
        VALKEY_URL: 'redis://localhost:6379/0',
        TELEGRAM_SOURCE_ENABLED: 'true',
        TELEGRAM_SOURCE_BOT_TOKEN: 'valid-source-bot-token',
        TELEGRAM_SOURCE_WEBHOOK_SECRET: 'longenoughsecret',
        TELEGRAM_SOURCE_ALLOWED_CHATS_JSON:
          '[{"chatId":"-100123","enabled":true},{"chatId":"-100123","enabled":true}]',
      }),
    ).toThrow(/Duplicate Telegram source chatId/);
  });
});

describe('parseConfig — Discord', () => {
  it('allows startup with Discord disabled and no token', () => {
    const cfg = parseConfig({
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
      VALKEY_URL: 'redis://localhost:6379/0',
      DISCORD_ENABLED: 'false',
    });
    expect(cfg.discord.enabled).toBe(false);
    expect(cfg.discord.botToken).toBe('');
    expect(cfg.discord.allowedGuilds).toEqual([]);
  });

  it('fails when enabled but token missing', () => {
    expect(() =>
      parseConfig({
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
        VALKEY_URL: 'redis://localhost:6379/0',
        DISCORD_ENABLED: 'true',
        DISCORD_ALLOWED_GUILDS_JSON:
          '[{"guildId":"123","enabled":true,"channels":[{"channelId":"456","enabled":true}]}]',
      }),
    ).toThrow(/DISCORD_BOT_TOKEN/);
  });

  it('fails when enabled but no allowed guilds', () => {
    expect(() =>
      parseConfig({
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
        VALKEY_URL: 'redis://localhost:6379/0',
        DISCORD_ENABLED: 'true',
        DISCORD_BOT_TOKEN: 'valid-discord-bot-token',
        DISCORD_ALLOWED_GUILDS_JSON: '[]',
      }),
    ).toThrow(/at least one enabled guild/);
  });

  it('parses allowed guilds and channels with defaults', () => {
    const cfg = parseConfig({
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
      VALKEY_URL: 'redis://localhost:6379/0',
      DISCORD_ENABLED: 'true',
      DISCORD_BOT_TOKEN: 'valid-discord-bot-token',
      DISCORD_ALLOWED_GUILDS_JSON:
        '[{"guildId":"123","name":"VN Devs","enabled":true,"channels":[{"channelId":"456","name":"freelance-jobs","enabled":true}]}]',
    });
    expect(cfg.discord.enabled).toBe(true);
    expect(cfg.discord.allowedGuilds).toHaveLength(1);
    expect(cfg.discord.allowedGuilds[0]!.guildId).toBe('123');
    expect(cfg.discord.allowedGuilds[0]!.channels).toHaveLength(1);
    expect(cfg.discord.messageContentIntent).toBe(true);
    expect(cfg.discord.includeBotMessages).toBe(false);
    expect(cfg.discord.maxInflightMessages).toBe(256);
  });

  it('rejects duplicate guild IDs', () => {
    expect(() =>
      parseConfig({
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
        VALKEY_URL: 'redis://localhost:6379/0',
        DISCORD_ENABLED: 'true',
        DISCORD_BOT_TOKEN: 'valid-discord-bot-token',
        DISCORD_ALLOWED_GUILDS_JSON:
          '[{"guildId":"123","enabled":true},{"guildId":"123","enabled":true}]',
      }),
    ).toThrow(/Duplicate Discord guildId/);
  });

  it('redacts Discord bot token but preserves allowed guilds JSON', () => {
    const redacted = redactEnv({
      DISCORD_BOT_TOKEN: 'discord-secret-token',
      DISCORD_ALLOWED_GUILDS_JSON: '[{"guildId":"123","enabled":true}]',
      TELEGRAM_SOURCE_BOT_TOKEN: 'telegram-source-secret',
      TELEGRAM_SOURCE_ALLOWED_CHATS_JSON: '[{"chatId":"-100","enabled":true}]',
    });
    expect(redacted['DISCORD_BOT_TOKEN']).toBe('[REDACTED]');
    expect(redacted['DISCORD_ALLOWED_GUILDS_JSON']).toBe('[{"guildId":"123","enabled":true}]');
    expect(redacted['TELEGRAM_SOURCE_BOT_TOKEN']).toBe('[REDACTED]');
    expect(redacted['TELEGRAM_SOURCE_ALLOWED_CHATS_JSON']).toBe('[{"chatId":"-100","enabled":true}]');
  });

  it('redacts Reddit client secret', () => {
    const redacted = redactEnv({
      REDDIT_CLIENT_SECRET: 'reddit-secret-value',
      REDDIT_CLIENT_ID: 'public-client-id',
    });
    expect(redacted['REDDIT_CLIENT_SECRET']).toBe('[REDACTED]');
    expect(redacted['REDDIT_CLIENT_ID']).toBe('public-client-id');
  });
});
