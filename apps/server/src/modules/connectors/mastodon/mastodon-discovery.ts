import type { Logger } from '@job-radar/observability';
import { MastodonError } from './mastodon-errors.js';

/**
 * Discover the Mastodon streaming API hostname for a given instance.
 *
 * The official API exposes `urls.streaming_api` in `/api/v1/instance` (and
 * `/api/v2/instance`). We request it with the user's bearer token, validate that
 * the discovered host is related to the configured instance host, and return a
 * clean streaming base URL.
 *
 * Credentials are never sent to an unrelated host.
 */

export interface StreamingDiscoveryResult {
  /** Streaming base URL, e.g. `wss://mastodon.social` or `https://mastodon.social`. */
  streamingBaseUrl: string;
}

export interface StreamingDiscoveryDeps {
  fetchImpl?: typeof fetch | undefined;
  logger?: Logger | undefined;
}

const DEFAULT_STREAM_PATH = '/api/v1/streaming';

export async function discoverStreamingUrl(
  baseUrl: string,
  accessToken: string,
  deps: StreamingDiscoveryDeps = {},
): Promise<StreamingDiscoveryResult> {
  const fetchImpl = deps.fetchImpl ?? globalThis.fetch;
  const instanceUrl = `${baseUrl.replace(/\/$/, '')}/api/v1/instance`;
  let response: Response;
  try {
    response = await fetchImpl(instanceUrl, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
    });
  } catch (err) {
    throw new MastodonError({
      category: 'TRANSIENT_NETWORK',
      code: 'TRANSIENT_NETWORK',
      retryable: true,
      safeMessage: `Mastodon instance discovery failed for ${baseUrl}: ${err instanceof Error ? err.message : String(err)}`,
    });
  }

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new MastodonError({
        category: response.status === 401 ? 'AUTH_INVALID' : 'PERMISSION_DENIED',
        code: 'AUTH_REQUIRED',
        retryable: false,
        safeMessage: `Mastodon instance ${baseUrl} rejected credentials during discovery (${response.status})`,
      });
    }
    throw new MastodonError({
      category: response.status >= 500 ? 'REMOTE_5XX' : 'REMOTE_4XX',
      code: response.status >= 500 ? 'REMOTE_5XX' : 'UNKNOWN',
      retryable: response.status >= 500,
      safeMessage: `Mastodon instance discovery returned ${response.status} for ${baseUrl}`,
    });
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new MastodonError({
      category: 'PARSER_SCHEMA',
      code: 'PARSER_SCHEMA',
      retryable: false,
      safeMessage: `Mastodon instance discovery returned invalid JSON for ${baseUrl}`,
    });
  }

  const streamingUrl = extractStreamingUrl(body);
  if (!streamingUrl) {
    // Fallback to the REST host with the default streaming path.
    return { streamingBaseUrl: `${baseUrl.replace(/\/$/, '')}${DEFAULT_STREAM_PATH}` };
  }

  if (!isHostRelated(baseUrl, streamingUrl)) {
    throw new MastodonError({
      category: 'CONFIG_INVALID',
      code: 'CONFIG_INVALID',
      retryable: false,
      safeMessage: `Discovered Mastodon streaming host ${new URL(streamingUrl).hostname} is unrelated to configured host ${new URL(baseUrl).hostname}`,
    });
  }

  return { streamingBaseUrl: streamingUrl.replace(/\/$/, '') };
}

function extractStreamingUrl(body: unknown): string | null {
  if (typeof body !== 'object' || body === null) return null;
  const urls = (body as { urls?: unknown }).urls;
  if (typeof urls !== 'object' || urls === null) return null;
  const streamingApi = (urls as { streaming_api?: unknown }).streaming_api;
  return typeof streamingApi === 'string' && streamingApi.length > 0 ? streamingApi : null;
}

function isHostRelated(baseUrl: string, discoveredUrl: string): boolean {
  try {
    const baseHost = new URL(baseUrl).hostname;
    const discHost = new URL(discoveredUrl).hostname;
    if (baseHost === discHost) return true;
    // Accept subdomains of the same eTLD+1-ish parent, e.g. streaming.example.social.
    const baseParts = baseHost.split('.').reverse();
    const discParts = discHost.split('.').reverse();
    if (baseParts.length >= 2 && discParts.length >= 2) {
      return baseParts[0] === discParts[0] && baseParts[1] === discParts[1];
    }
    return false;
  } catch {
    return false;
  }
}
