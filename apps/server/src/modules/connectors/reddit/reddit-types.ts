/**
 * Reddit connector domain types.
 *
 * Uses ONLY the official Reddit Data API with OAuth2 client credentials
 * (script app). Per MASTER_PLAN §20/Tier B: Reddit stays feature-flagged OFF
 * until the operator completes a dated terms-of-use review.
 */

export interface RedditSubredditSource {
  /** Subreddit name without the r/ prefix (e.g. 'forhire', 'jobbit'). */
  name: string;
  enabled: boolean;
}

/** OAuth2 access token response. */
export interface RedditTokenResponse {
  access_token?: string;
  token_type?: string;
  error?: string;
}

export interface RedditListingPost {
  id: string;
  title?: string;
  selftext?: string;
  author?: string;
  permalink?: string;
  url?: string;
  created_utc?: number;
  subreddit?: string;
  link_flair_text?: string | null;
  over_18?: boolean;
  stickied?: boolean;
}

export interface RedditListingChild {
  data?: RedditListingPost;
}

export interface RedditListingResponse {
  kind?: string;
  data?: {
    children?: RedditListingChild[];
    after?: string | null;
  };
}

export interface RedditPost {
  externalId: string;
  title: string;
  body: string;
  author?: string;
  permalink: string;
  publishedAt?: string;
  subreddit: string;
  flair?: string;
  source: RedditSubredditSource;
}

export interface RedditApiClient {
  fetchPosts(source: RedditSubredditSource): Promise<RedditPost[]>;
}
