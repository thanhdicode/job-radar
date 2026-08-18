/**
 * Safely convert Mastodon status `content` HTML to plain text.
 *
 * Mastodon content is sanitized server-side, but it still contains HTML tags,
 * entities, and inline mentions/links. We strip markup without executing
 * anything, decode common entities, and collapse whitespace.
 */

const BLOCK_TAGS = new Set([
  'p',
  'div',
  'br',
  'li',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'blockquote',
  'pre',
  'table',
  'tr',
]);

export function htmlToPlainText(html: string): string {
  if (!html) return '';

  // Drop <script>, <style> and their contents entirely.
  let cleaned = html.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script\s*>/gi, '');
  cleaned = cleaned.replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style\s*>/gi, '');

  // Convert block-level tags to line breaks before stripping remaining tags.
  cleaned = cleaned.replace(/<\/?([a-z0-9]+)\b[^>]*>/gi, (match, tag: string) => {
    const lower = tag.toLowerCase();
    if (lower === 'br') return '\n';
    if (BLOCK_TAGS.has(lower)) return '\n';
    return '';
  });

  // Decode common HTML entities.
  cleaned = decodeHtmlEntities(cleaned);

  // Collapse whitespace but preserve intentional line breaks.
  cleaned = cleaned
    .split('\n')
    .map((line) => line.trim().replace(/\s+/g, ' '))
    .filter((line) => line.length > 0)
    .join('\n');

  return cleaned.trim();
}

const ENTITY_MAP: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  '#39': "'",
  '#x27': "'",
  '#x2F': '/',
  nbsp: ' ',
};

function decodeHtmlEntities(input: string): string {
  return input.replace(/&([a-zA-Z0-9#]+);/g, (match, entity: string) => {
    const named = entity.toLowerCase();
    if (named in ENTITY_MAP) return ENTITY_MAP[named]!;
    if (named.startsWith('#x')) {
      const code = Number.parseInt(named.slice(2), 16);
      if (Number.isFinite(code)) return String.fromCodePoint(code);
    }
    if (named.startsWith('#')) {
      const code = Number.parseInt(named.slice(1), 10);
      if (Number.isFinite(code)) return String.fromCodePoint(code);
    }
    return match;
  });
}
