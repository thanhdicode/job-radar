import type { Logger } from '@job-radar/observability';
import type {
  RedditApiClient,
  RedditPost,
  RedditSubredditSource,
  RedditListingResponse,
  RedditTokenResponse,
} from './reddit-types.js';

/**
 * Official Reddit Data API client with OAuth2 client-credentials flow.
 *
 * - Token: POST https://www.reddit.com/api/v1/access_token (Basic auth)
 * - Posts: GET https://oauth.reddit.com/r/{sub}/new?limit=50
 *
 * The User-Agent follows Reddit's documented format:
 *   <platform>:<app id>:<version string> (by /u/<username>)
 * Responses are validated upstream; this client performs bounded fetches
 * with AbortController timeouts.
 */

export interface RedditClientDeps {
  logger: Logger;
  clientId: string;
  clientSecret: string;
  /** Reddit-required descriptive UA. */
  userAgent: string;
  timeoutMs?: number;
}

const TOKEN_URL = 'https://www.reddit.com/api/v1/access_token';
const OAUTH_BASE = 'https://oauth.reddit.com';
const MAX_BODY_BYTES = 1_048_576;

/** Refresh the token when older than ~55 minutes (tokens live 60 min). */
const TOKEN_TTL_MS = 55 * 60 * 1000;

export class RedditClient implements RedditApiClient {
  private readonly logger: Logger;
  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly userAgent: string;
  private readonly timeoutMs: number;

  private accessToken: string | null = null;
  private tokenFetchedAt = 0;

  constructor(deps: RedditClientDeps) {
    this.logger = deps.logger;
    this.clientId = deps.clientId;
    this.clientSecret = deps.clientSecret;
    this.userAgent = deps.userAgent;
    this.timeoutMs = deps.timeoutMs ?? 15000;
  }

  async fetchPosts(source: RedditSubredditSource): Promise<RedditPost[]> {
    const token = await this.getToken();
    const url = `${OAUTH_BASE}/r/${encodeURIComponent(source.name)}/new?limit=50`;
    const body = await this.fetchJson(url, token);
    return this.parseListing(body, source);
  }

  parseListing(body: unknown, source: RedditSubredditSource): RedditPost[] {
    const posts: RedditPost[] = [];
    const parsed = body as RedditListingResponse | null;
    const children = parsed?.data?.children ?? [];
    for (const child of children) {
      const data = child.data;
      if (!data || !data.id) continue;
      // Skip stickied mod posts and deleted/removed content.
      if (data.stickied) continue;
      const title = data.title ?? '';
      const bodyText = data.selftext ?? '';
      if (!title && !bodyText) continue;

      posts.push({
        externalId: data.id,
        title: title || '(untitled)',
        body: bodyText.slice(0, 8000),
        ...(data.author ? { author: data.author } : {}),
        permalink: `https://www.reddit.com${data.permalink ?? ''}`,
        ...(typeof data.created_utc === 'number'
          ? { publishedAt: new Date(data.created_utc * 1000).toISOString() }
          : {}),
        subreddit: data.subreddit ?? source.name,
        ...(data.link_flair_text ? { flair: data.link_flair_text } : {}),
        source,
      });
    }
    return posts;
  }

  private async getToken(): Promise<string> {
    const now = Date.now();
    if (this.accessToken && now - this.tokenFetchedAt < TOKEN_TTL_MS) {
      return this.accessToken;
    }

    const auth = Buffer.from(`${this.clientId}:${this.clientSecret}`).toString('base64');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const res = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': this.userAgent,
        },
        body: 'grant_type=client_credentials',
        signal: controller.signal,
      });

      if (res.status === 401) {
        throw new Error('Reddit OAuth rejected credentials (401)');
      }
      if (!res.ok) {
        throw new Error(`Reddit token fetch failed: ${res.status} ${res.statusText}`);
      }

      const text = await res.text();
      if (text.length > MAX_BODY_BYTES) throw new Error('Reddit token response too large');
      const data = JSON.parse(text) as RedditTokenResponse;
      if (!data.access_token) {
        throw new Error(`Reddit OAuth error: ${data.error ?? 'no access_token'}`);
      }

      this.accessToken = data.access_token;
      this.tokenFetchedAt = now;
      this.logger.debug('reddit oauth token refreshed');
      return this.accessToken;
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error(`Reddit token fetch timed out after ${this.timeoutMs}ms`);
      }
      throw err;
    } finally {
      clearTimeout(timeout);
    }
  }

  private async fetchJson(url: string, token: string): Promise<unknown> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const res = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
          'User-Agent': this.userAgent,
        },
        signal: controller.signal,
      });

      if (res.status === 429) {
        throw new Error(`Reddit rate limited (429): ${url}`);
      }
      if (!res.ok) {
        throw new Error(`Reddit fetch failed: ${res.status} ${res.statusText} for ${url}`);
      }

      const text = await res.text();
      if (text.length > MAX_BODY_BYTES) throw new Error(`Reddit response exceeds limit: ${url}`);
      return JSON.parse(text) as unknown;
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error(`Reddit fetch timed out after ${this.timeoutMs}ms for ${url}`);
      }
      throw err;
    } finally {
      clearTimeout(timeout);
    }
  }
}
