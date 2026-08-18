import { describe, it, expect } from 'vitest';
import { mapRssItemToRawEvent, mapAtomEntryToRawEvent } from './rss-mapper.js';
import type { RssItem, AtomEntry } from './rss-schemas.js';
import { parseXml } from './rss-feed-client.js';
import { rssFeedSchema, atomFeedSchema } from './rss-schemas.js';

const FEED_URL = 'https://example.com/feed.xml';
const FEED_TITLE = 'Test Feed';

describe('rss-mapper', () => {
  describe('mapRssItemToRawEvent', () => {
    it('maps a full RSS item', () => {
      const item: RssItem = {
        title: 'Looking for a React developer',
        link: 'https://example.com/jobs/1',
        description: 'Need someone to build a landing page',
        pubDate: 'Mon, 15 Jan 2026 10:00:00 GMT',
        guid: 'job-001',
      };
      const event = mapRssItemToRawEvent(item, FEED_URL, FEED_TITLE);
      expect(event.connectorType).toBe('rss');
      expect(event.sourceEventId).toBe('rss:job-001');
      expect(event.content.textOriginal).toContain('Looking for a React developer');
      expect(event.content.textOriginal).toContain('Need someone to build a landing page');
      expect(event.content.canonicalUrl).toBe('https://example.com/jobs/1');
      expect(event.content.openAction).toEqual({ kind: 'url', url: 'https://example.com/jobs/1' });
      expect(event.community?.kind).toBe('feed');
    });

    it('handles item without link', () => {
      const item: RssItem = {
        title: 'Test job post',
        guid: 'job-002',
      };
      const event = mapRssItemToRawEvent(item, FEED_URL, FEED_TITLE);
      expect(event.content.openAction).toEqual({ kind: 'none', reasonCode: 'no_link' });
    });

    it('strips HTML from description', () => {
      const item: RssItem = {
        title: 'Job',
        description: '<p>Need <b>developer</b> for <a href="#">project</a></p>',
        guid: 'job-003',
      };
      const event = mapRssItemToRawEvent(item, FEED_URL, FEED_TITLE);
      expect(event.content.textOriginal).not.toContain('<p>');
      expect(event.content.textOriginal).toContain('developer');
    });

    it('uses link as sourceEventId when guid is missing', () => {
      const item: RssItem = {
        title: 'No GUID',
        link: 'https://example.com/jobs/4',
      };
      const event = mapRssItemToRawEvent(item, FEED_URL, FEED_TITLE);
      expect(event.sourceEventId).toBe('rss:https://example.com/jobs/4');
    });
  });

  describe('mapAtomEntryToRawEvent', () => {
    it('maps an Atom entry with string link', () => {
      const entry: AtomEntry = {
        title: 'Atom job post',
        id: 'atom-001',
        link: 'https://example.com/atom/1',
        summary: 'Need a developer',
        published: '2026-01-15T10:00:00Z',
      };
      const event = mapAtomEntryToRawEvent(entry, FEED_URL, FEED_TITLE);
      expect(event.connectorType).toBe('rss');
      expect(event.sourceEventId).toBe('rss:atom-001');
      expect(event.content.canonicalUrl).toBe('https://example.com/atom/1');
      expect(event.platform.rawType).toBe('atom');
    });

    it('maps an Atom entry with object link', () => {
      const entry: AtomEntry = {
        title: 'Atom with object link',
        id: 'atom-002',
        link: { '@href': 'https://example.com/atom/2', '@rel': 'alternate' },
        content: 'Full content here',
      };
      const event = mapAtomEntryToRawEvent(entry, FEED_URL, FEED_TITLE);
      expect(event.content.canonicalUrl).toBe('https://example.com/atom/2');
    });

    it('handles entry without link', () => {
      const entry: AtomEntry = {
        title: 'No link',
        id: 'atom-003',
      };
      const event = mapAtomEntryToRawEvent(entry, FEED_URL, FEED_TITLE);
      expect(event.content.openAction).toEqual({ kind: 'none', reasonCode: 'no_link' });
    });
  });
});

describe('XML parser', () => {
  it('parses a simple RSS feed', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0">
        <channel>
          <title>Test Feed</title>
          <link>https://example.com</link>
          <description>A test feed</description>
          <item>
            <title>Job 1</title>
            <link>https://example.com/jobs/1</link>
            <description>Need a dev</description>
            <guid>job-1</guid>
            <pubDate>Mon, 15 Jan 2026 10:00:00 GMT</pubDate>
          </item>
          <item>
            <title>Job 2</title>
            <link>https://example.com/jobs/2</link>
            <guid>job-2</guid>
          </item>
        </channel>
      </rss>`;
    const obj = parseXml(xml);
    const parsed = rssFeedSchema.safeParse(obj);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.rss.channel.item).toHaveLength(2);
      expect(parsed.data.rss.channel.item[0]!.title).toBe('Job 1');
    }
  });

  it('parses a simple Atom feed', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <feed xmlns="http://www.w3.org/2005/Atom">
        <title>Atom Test Feed</title>
        <id>urn:uuid:test</id>
        <entry>
          <title>Atom Job 1</title>
          <id>atom-job-1</id>
          <link href="https://example.com/atom/1" rel="alternate"/>
          <summary>Need a developer</summary>
          <published>2026-01-15T10:00:00Z</published>
        </entry>
      </feed>`;
    const obj = parseXml(xml);
    const parsed = atomFeedSchema.safeParse(obj);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.feed.entry).toHaveLength(1);
      expect(parsed.data.feed.entry[0]!.title).toBe('Atom Job 1');
    }
  });

  it('handles CDATA sections', () => {
    const xml = `<rss><channel><title>Test</title><item><title><![CDATA[CDATA title]]></title><guid>cdata-1</guid></item></channel></rss>`;
    const obj = parseXml(xml);
    const parsed = rssFeedSchema.safeParse(obj);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.rss.channel.item[0]!.title).toBe('CDATA title');
    }
  });

  it('handles XML entities', () => {
    const xml = `<rss><channel><title>Test &amp; Co</title><item><title>Job &lt;special&gt;</title><guid>ent-1</guid></item></channel></rss>`;
    const obj = parseXml(xml);
    const parsed = rssFeedSchema.safeParse(obj);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.rss.channel.item[0]!.title).toBe('Job <special>');
    }
  });
});
