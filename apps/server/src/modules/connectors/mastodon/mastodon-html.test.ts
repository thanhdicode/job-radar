import { describe, it, expect } from 'vitest';
import { htmlToPlainText } from './mastodon-html.js';

describe('mastodon-html', () => {
  it('removes tags and decodes entities', () => {
    const html = '<p>Cần dev làm website.</p><br>Inbox báo giá.';
    expect(htmlToPlainText(html)).toBe('Cần dev làm website.\nInbox báo giá.');
  });

  it('drops script and style contents entirely', () => {
    const html = 'Hello <script>alert(1)</script>world';
    expect(htmlToPlainText(html)).toBe('Hello world');
  });

  it('decodes common HTML entities', () => {
    expect(htmlToPlainText('Cần dev &amp; designer &lt;3')).toBe('Cần dev & designer <3');
  });

  it('returns empty string for empty or non-string input', () => {
    expect(htmlToPlainText('')).toBe('');
    expect(htmlToPlainText(undefined as unknown as string)).toBe('');
  });
});
