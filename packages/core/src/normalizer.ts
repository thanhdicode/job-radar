import { createHash, randomUUID } from 'node:crypto';
import type {
  RawOpportunityEvent,
  NormalizedObservation,
  ExternalOpenAction,
} from '@job-radar/contracts';

const URL_REGEX = /https?:\/\/[^\s<>"')]+/gi;
const PHONE_REGEX = /(?:\+?84|0)\s?\d[\d\s.-]{7,15}\d/g;
const HANDLE_REGEX = /@[\w.]{2,64}/g;

/** NFKC + lowercase + whitespace collapse, preserving Vietnamese diacritics. */
export function normalizePreservingAccents(input: string): string {
  return input
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Accent-folded search form: removes Vietnamese tone marks and special chars. */
export function foldAccents(input: string): string {
  const noDChar = input.normalize('NFKC').replace(/[đĐ]/g, (m) => (m === 'đ' ? 'd' : 'D'));
  return noDChar
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeUrl(url: string): string {
  try {
    const u = new URL(url);
    u.hash = '';
    u.searchParams.delete('utm_source');
    u.searchParams.delete('utm_medium');
    u.searchParams.delete('utm_campaign');
    u.searchParams.delete('fbclid');
    u.searchParams.delete('gclid');
    return u.toString().replace(/\/$/, '');
  } catch {
    return url;
  }
}

function sha256Hex(content: string): string {
  return createHash('sha256').update(content).digest('hex');
}

export function computeFingerprintExact(textNormalized: string, canonicalUrl?: string): string {
  const urlPart = canonicalUrl ? normalizeUrl(canonicalUrl) : '';
  return sha256Hex(`${textNormalized}|${urlPart}`);
}

export function computeFingerprintNear(textNormalized: string): string {
  return sha256Hex(textNormalized);
}

export function extractUrls(text: string): string[] {
  const matches = text.match(URL_REGEX);
  return matches ? [...new Set(matches)] : [];
}

export function extractPhones(text: string): string[] {
  const matches = text.match(PHONE_REGEX);
  return matches ? [...new Set(matches.map((m) => m.replace(/\s/g, '')))] : [];
}

export function extractHandles(text: string): string[] {
  const matches = text.match(HANDLE_REGEX);
  return matches ? [...new Set(matches)] : [];
}

function resolveOpenAction(event: RawOpportunityEvent, urls: string[]): ExternalOpenAction {
  if (event.content.openAction) return event.content.openAction;
  if (event.content.canonicalUrl) return { kind: 'url', url: event.content.canonicalUrl };
  if (urls[0]) return { kind: 'url', url: urls[0] };
  return { kind: 'none', reasonCode: 'NO_OPEN_ACTION' };
}

export interface NormalizeOptions {
  observationId?: string;
}

export function normalizeEvent(
  event: RawOpportunityEvent,
  opts: NormalizeOptions = {},
): NormalizedObservation {
  const textOriginal = event.content.textOriginal;
  const textNormalized = normalizePreservingAccents(textOriginal);
  const textSearch = foldAccents(textNormalized);

  const urls = extractUrls(textOriginal);
  const primaryUrl = event.content.canonicalUrl ?? urls[0];
  const fingerprintExact = computeFingerprintExact(textNormalized, primaryUrl);
  const fingerprintNear = computeFingerprintNear(textNormalized);

  const connectorReceivedAt = new Date(event.connectorReceivedAt);
  const sourcePublishedAt = event.sourcePublishedAt
    ? new Date(event.sourcePublishedAt)
    : undefined;

  return {
    observationId: opts.observationId ?? randomUUID(),
    sourceId: event.sourceId,
    sourceEventId: event.sourceEventId,
    connectorType: event.connectorType,
    textOriginal,
    textNormalized,
    textSearch,
    urls,
    phones: extractPhones(textOriginal),
    handles: extractHandles(textOriginal),
    connectorReceivedAt,
    fingerprintExact,
    fingerprintNear,
    openAction: resolveOpenAction(event, urls),
    metadata: {
      canonicalUrl: primaryUrl,
      parserVersion: event.platform.parserVersion,
      languageHint: event.content.languageHint,
      queryTags: event.platform.queryTags,
      ...(event.content.title !== undefined ? { title: event.content.title } : {}),
    },
    ...(sourcePublishedAt ? { sourcePublishedAt } : {}),
    ...(event.author ? { author: event.author as Record<string, string> } : {}),
    ...(event.community ? { community: event.community as Record<string, string> } : {}),
  };
}
