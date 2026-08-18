export const X_PARSER_VERSION = 'x-v1.0.0';

export interface XMatchingRule {
  id: string;
  tag: string;
}

export interface XUser {
  id: string;
  username?: string | undefined;
  name?: string | undefined;
}

export interface XPost {
  id: string;
  text: string;
  author_id?: string | undefined;
  created_at?: string | undefined;
  lang?: string | undefined;
  conversation_id?: string | undefined;
  edit_history_tweet_ids?: string[] | undefined;
}

export interface XStreamEvent {
  data: XPost;
  matching_rules?: XMatchingRule[] | undefined;
  includes?: {
    users?: XUser[] | undefined;
  } | undefined;
}

export interface CompiledXRule {
  localId: string;
  tag: string;
  value: string;
  language: 'vi' | 'en' | 'mixed';
  category: string;
  broadness: 'narrow' | 'medium';
  charCount: number;
  phrases: string[];
}

export interface RemoteXRule {
  id: string;
  value: string;
  tag?: string | undefined;
}

export interface XRateLimitInfo {
  limit?: number;
  remaining?: number;
  resetEpochSeconds?: number;
  retryAfterSeconds?: number;
}

export type XErrorCategory =
  | 'AUTH_REQUIRED'
  | 'FORBIDDEN'
  | 'RATE_LIMITED'
  | 'INVALID_RULE'
  | 'RULE_LIMIT'
  | 'TRANSIENT_NETWORK'
  | 'REMOTE_5XX'
  | 'MALFORMED_RESPONSE'
  | 'UNKNOWN'
  | 'ABORTED';
