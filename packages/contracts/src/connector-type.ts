export type ConnectorType =
  | 'synthetic'
  | 'threads'
  | 'x'
  | 'bluesky'
  | 'mastodon'
  | 'telegram'
  | 'discord'
  | 'facebook_android'
  | 'facebook_browser'
  | 'reddit'
  | 'rss'
  | 'youtube';

export const CONNECTOR_TYPES: readonly ConnectorType[] = [
  'synthetic',
  'threads',
  'x',
  'bluesky',
  'mastodon',
  'telegram',
  'discord',
  'facebook_android',
  'facebook_browser',
  'reddit',
  'rss',
  'youtube',
] as const;
