import type { Logger } from '@job-radar/observability';

/**
 * RSS/Atom feed client with conditional GET (ETag / If-Modified-Since).
 * Uses fetch with timeout and abort controller.
 * Feed content is untrusted — parsed by Zod schemas in the caller.
 */

export interface FeedFetchResult {
  status: number;
  body: string;
  etag: string | null;
  lastModified: string | null;
  notModified: boolean;
}

export interface FeedCheckpoint {
  etag: string | null;
  lastModified: string | null;
  lastPubDate: string | null;
}

export class RssFeedClient {
  constructor(
    private readonly logger: Logger,
    private readonly timeoutMs: number = 15000,
  ) {}

  async fetchFeed(
    url: string,
    checkpoint: FeedCheckpoint | null,
  ): Promise<FeedFetchResult> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const headers: Record<string, string> = {
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
        'User-Agent': 'JobRadar/1.0 (RSS Feed Monitor)',
      };
      if (checkpoint?.etag) {
        headers['If-None-Match'] = checkpoint.etag;
      }
      if (checkpoint?.lastModified) {
        headers['If-Modified-Since'] = checkpoint.lastModified;
      }

      const res = await fetch(url, {
        headers,
        signal: controller.signal,
        redirect: 'follow',
      });

      const etag = res.headers.get('etag');
      const lastModified = res.headers.get('last-modified');

      if (res.status === 304) {
        return { status: 304, body: '', etag, lastModified, notModified: true };
      }

      if (!res.ok) {
        throw new Error(`Feed fetch failed: ${res.status} ${res.statusText}`);
      }

      const body = await res.text();
      // Body size limit: 1MB
      if (body.length > 1_048_576) {
        throw new Error('Feed body exceeds 1MB limit');
      }

      return {
        status: res.status,
        body,
        etag,
        lastModified,
        notModified: false,
      };
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error(`Feed fetch timed out after ${this.timeoutMs}ms`);
      }
      throw err;
    } finally {
      clearTimeout(timeout);
    }
  }
}

/**
 * Simple XML parser for RSS/Atom feeds.
 * Uses a minimal DOM-like parser that handles the subset of XML
 * used by RSS 2.0 and Atom 1.0 feeds.
 * Does NOT use external XML libraries to keep dependencies minimal.
 * All parsed output is validated by Zod schemas in the caller.
 */
export interface XmlNode {
  name: string;
  attributes: Record<string, string>;
  children: XmlNode[];
  textContent: string;
}

export function parseXml(xml: string): Record<string, unknown> {
  const parser = new SimpleXmlParser(xml);
  const root = parser.parse();
  return { [root.name]: xmlNodeToObject(root) };
}

class SimpleXmlParser {
  private pos = 0;
  private readonly input: string;

  constructor(input: string) {
    // Strip XML declaration and DOCTYPE
    this.input = input.replace(/<\?xml[^>]*\?>/g, '').replace(/<!DOCTYPE[^>]*>/g, '').trim();
  }

  parse(): XmlNode {
    // Wrap in a root if not already
    const root = this.parseElement();
    if (!root) {
      throw new Error('XML parse error: no root element');
    }
    return root;
  }

  private parseElement(): XmlNode | null {
    this.skipWhitespace();
    if (this.pos >= this.input.length || this.input[this.pos] !== '<') {
      return null;
    }

    // Skip comments and CDATA
    while (this.input.startsWith('<!--', this.pos)) {
      const end = this.input.indexOf('-->', this.pos + 4);
      if (end === -1) break;
      this.pos = end + 3;
      this.skipWhitespace();
    }

    if (this.pos >= this.input.length || this.input[this.pos] !== '<') return null;

    // Opening tag
    this.pos++; // skip <
    const name = this.readName();
    const attributes = this.parseAttributes();

    // Self-closing tag
    if (this.input[this.pos] === '/') {
      this.pos += 2; // skip />
      return { name, attributes, children: [], textContent: '' };
    }

    // Skip >
    if (this.input[this.pos] === '>') this.pos++;

    const children: XmlNode[] = [];
    let textContent = '';

    while (this.pos < this.input.length) {
      this.skipWhitespace();
      if (this.pos >= this.input.length) break;

      // Closing tag
      if (this.input.startsWith('</', this.pos)) {
        this.pos += 2;
        this.readName(); // skip closing name
        while (this.pos < this.input.length && this.input[this.pos] !== '>') this.pos++;
        if (this.pos < this.input.length) this.pos++;
        break;
      }

      // CDATA
      if (this.input.startsWith('<![CDATA[', this.pos)) {
        const end = this.input.indexOf(']]>', this.pos + 9);
        if (end !== -1) {
          textContent += this.input.slice(this.pos + 9, end);
          this.pos = end + 3;
          continue;
        }
      }

      // Child element
      if (this.input[this.pos] === '<') {
        const child = this.parseElement();
        if (child) children.push(child);
        continue;
      }

      // Text content
      const textEnd = this.input.indexOf('<', this.pos);
      if (textEnd === -1) {
        textContent += this.decodeEntities(this.input.slice(this.pos));
        this.pos = this.input.length;
      } else {
        textContent += this.decodeEntities(this.input.slice(this.pos, textEnd));
        this.pos = textEnd;
      }
    }

    return { name, attributes, children, textContent: textContent.trim() };
  }

  private parseAttributes(): Record<string, string> {
    const attrs: Record<string, string> = {};
    while (this.pos < this.input.length && this.input[this.pos] !== '>' && this.input[this.pos] !== '/') {
      this.skipWhitespace();
      if (this.input[this.pos] === '>' || this.input[this.pos] === '/') break;
      const key = this.readName();
      if (!key) break;
      let value = '';
      if (this.input[this.pos] === '=') {
        this.pos++;
        const quote = this.input[this.pos];
        if (quote === '"' || quote === "'") {
          this.pos++;
          const end = this.input.indexOf(quote, this.pos);
          if (end !== -1) {
            value = this.decodeEntities(this.input.slice(this.pos, end));
            this.pos = end + 1;
          }
        }
      }
      attrs[key] = value;
    }
    return attrs;
  }

  private readName(): string {
    const start = this.pos;
    while (this.pos < this.input.length) {
      const c = this.input[this.pos];
      if (c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '>' || c === '/' || c === '=') {
        break;
      }
      this.pos++;
    }
    return this.input.slice(start, this.pos);
  }

  private skipWhitespace(): void {
    while (this.pos < this.input.length) {
      const c = this.input[this.pos];
      if (c === ' ' || c === '\t' || c === '\n' || c === '\r') {
        this.pos++;
      } else {
        break;
      }
    }
  }

  private decodeEntities(text: string): string {
    return text
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&nbsp;/g, ' ');
  }
}

/**
 * Convert XmlNode tree into a plain object for Zod validation.
 */
export function xmlNodeToObject(node: XmlNode): unknown {
  // If node has children, build an object
  if (node.children.length > 0) {
    const result: Record<string, unknown> = {};
    // Also include attributes
    for (const [key, value] of Object.entries(node.attributes)) {
      result[`@${key}`] = value;
    }
    // Group children by name; if multiple children have the same name, make an array
    const childMap = new Map<string, XmlNode[]>();
    for (const child of node.children) {
      const existing = childMap.get(child.name);
      if (existing) existing.push(child);
      else childMap.set(child.name, [child]);
    }
    for (const [name, children] of childMap) {
      if (children.length === 1) {
        result[name] = xmlNodeToObject(children[0]!);
      } else {
        result[name] = children.map((c) => xmlNodeToObject(c));
      }
    }
    // Include text content if present alongside children
    if (node.textContent && Object.keys(result).length > 0) {
      result['#text'] = node.textContent;
    }
    return result;
  }
  // Leaf node — return text content, or attributes if no text
  if (Object.keys(node.attributes).length > 0) {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(node.attributes)) {
      result[`@${key}`] = value;
    }
    if (node.textContent) result['#text'] = node.textContent;
    return result;
  }
  return node.textContent;
}
