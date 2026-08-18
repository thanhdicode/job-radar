import { randomUUID } from 'node:crypto';
import type { RawOpportunityEvent, ConnectorType } from '@job-radar/contracts';

export const SYNTHETIC_SOURCE_ID = '00000000-0000-0000-0000-000000000010';
export const SYNTHETIC_CONNECTOR_TYPE: ConnectorType = 'synthetic';
export const PARSER_VERSION = 'synthetic-1.0.0';

export interface SyntheticFixture {
  sourceEventId: string;
  text: string;
  title?: string;
  canonicalUrl?: string;
  languageHint?: string;
  author?: { username?: string; displayName?: string };
  community?: { name?: string; kind?: 'group' | 'channel' | 'unknown' };
}

export const SYNTHETIC_FIXTURES: Record<string, SyntheticFixture> = {
  'hot-vi-001': {
    sourceEventId: 'hot-vi-001',
    text: 'Cần người làm landing page bán mỹ phẩm, budget 5tr, cần trong tuần, ib mình.',
    languageHint: 'vi',
    community: { name: 'Cộng đồng Freelancer VN', kind: 'group' },
  },
  'negative-vi-001': {
    sourceEventId: 'negative-vi-001',
    text: 'Em nhận làm website giá sinh viên, đang tìm thêm job freelance, ai cần ib em.',
    languageHint: 'vi',
    author: { username: 'sinhvien_dev' },
  },
  'hot-en-001': {
    sourceEventId: 'hot-en-001',
    text: 'Looking for a freelancer to build a small admin dashboard this week. DM me with a quote.',
    languageHint: 'en',
    community: { name: 'Web Dev Jobs', kind: 'group' },
  },
  'markup-attack-001': {
    sourceEventId: 'markup-attack-001',
    text: 'Cần người làm website, budget 5tr, cần gấp, ib mình. <script>alert("xss")</script> & <b>bold</b> javascript:alert(1) https://evil.example.com/click?t=<img>',
    languageHint: 'vi',
    canonicalUrl: 'javascript:alert(1)',
  },
};

export interface SyntheticEmitOptions {
  fixtureId?: string | undefined;
  sourceId?: string | undefined;
  sourceEventId?: string | undefined;
  text?: string | undefined;
  title?: string | undefined;
  canonicalUrl?: string | undefined;
  languageHint?: string | undefined;
  author?: { username?: string | undefined; displayName?: string | undefined } | undefined;
  community?: { name?: string | undefined; kind?: 'group' | 'channel' | 'unknown' | undefined } | undefined;
  sourcePublishedAt?: Date | undefined;
}

export function createSyntheticEvent(opts: SyntheticEmitOptions = {}): RawOpportunityEvent {
  const fixture = opts.fixtureId ? SYNTHETIC_FIXTURES[opts.fixtureId] : undefined;
  const sourceEventId = opts.sourceEventId ?? fixture?.sourceEventId ?? randomUUID();
  const text = opts.text ?? fixture?.text ?? '';
  const author = opts.author ?? fixture?.author;
  const community = opts.community ?? fixture?.community;
  const title = opts.title ?? fixture?.title;
  const languageHint = opts.languageHint ?? fixture?.languageHint;
  const canonicalUrl = opts.canonicalUrl ?? fixture?.canonicalUrl;
  const now = new Date();

  return {
    schemaVersion: 1,
    connectorType: SYNTHETIC_CONNECTOR_TYPE,
    sourceId: opts.sourceId ?? SYNTHETIC_SOURCE_ID,
    sourceEventId,
    sourcePublishedAt: (opts.sourcePublishedAt ?? now).toISOString(),
    connectorReceivedAt: now.toISOString(),
    content: {
      textOriginal: text,
      ...(title !== undefined ? { title } : {}),
      ...(languageHint !== undefined ? { languageHint } : {}),
      ...(canonicalUrl !== undefined ? { canonicalUrl } : {}),
    },
    platform: {
      rawType: 'synthetic',
      parserVersion: PARSER_VERSION,
    },
    ...(author
      ? {
          author: {
            ...(author.username !== undefined ? { username: author.username } : {}),
            ...(author.displayName !== undefined ? { displayName: author.displayName } : {}),
          },
        }
      : {}),
    ...(community
      ? {
          community: {
            ...(community.name !== undefined ? { name: community.name } : {}),
            ...(community.kind !== undefined ? { kind: community.kind } : {}),
          },
        }
      : {}),
  };
}
