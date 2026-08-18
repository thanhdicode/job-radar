import { describe, it, expect } from 'vitest';
import { escapeHtml, isSafeUrl, sanitizeOpenAction, renderAlert } from './renderer.js';
import type { NotificationIntent } from '@job-radar/contracts';

describe('escapeHtml', () => {
  it('escapes & < >', () => {
    expect(escapeHtml('a & b < c > d')).toBe('a &amp; b &lt; c &gt; d');
  });
  it('escapes script tags', () => {
    expect(escapeHtml('<script>alert(1)</script>')).toBe(
      '&lt;script&gt;alert(1)&lt;/script&gt;',
    );
  });
});

describe('isSafeUrl', () => {
  it('accepts http and https', () => {
    expect(isSafeUrl('https://example.com')).toBe(true);
    expect(isSafeUrl('http://example.com/path')).toBe(true);
  });
  it('rejects javascript: scheme', () => {
    expect(isSafeUrl('javascript:alert(1)')).toBe(false);
  });
  it('rejects data: scheme', () => {
    expect(isSafeUrl('data:text/html,<script>')).toBe(false);
  });
  it('rejects malformed URLs', () => {
    expect(isSafeUrl('not a url')).toBe(false);
  });
});

describe('sanitizeOpenAction', () => {
  it('returns URL for safe http links', () => {
    const r = sanitizeOpenAction({ kind: 'url', url: 'https://example.com/post' });
    expect(r.url).toBe('https://example.com/post');
    expect(r.label).toBe('OPEN POST');
  });
  it('returns null URL for javascript: scheme', () => {
    const r = sanitizeOpenAction({ kind: 'url', url: 'javascript:alert(1)' });
    expect(r.url).toBeNull();
  });
  it('returns null for none action', () => {
    const r = sanitizeOpenAction({ kind: 'none', reasonCode: 'NO_OPEN_ACTION' });
    expect(r.url).toBeNull();
  });
});

describe('renderAlert markup attack', () => {
  it('escapes malicious HTML in text and rejects unsafe URL', () => {
    const intent: NotificationIntent = {
      notificationId: 'n1',
      opportunityId: 'op1',
      channel: 'telegram',
      generation: 1,
      band: 'HOT',
      score: 80,
      sourceId: 'src1',
      connectorType: 'synthetic',
      textOriginal:
        'Cần người làm website. <script>alert("xss")</script> & <b>bold</b> javascript:alert(1)',
      textNormalized: 'can nguoi lam website',
      openAction: { kind: 'url', url: 'javascript:alert(1)' },
      matchedEvidence: ['can nguoi lam'],
      suppressionReasons: [],
      createdAt: new Date(),
    };
    const rendered = renderAlert(intent);
    expect(rendered.text).not.toContain('<script>');
    expect(rendered.text).not.toContain('<b>bold</b>');
    expect(rendered.text).toContain('&lt;script&gt;');
    expect(rendered.text).toContain('&lt;b&gt;bold&lt;/b&gt;');

    // The inline keyboard must not contain a javascript: URL.
    const allButtons = rendered.replyMarkup.inline_keyboard.flat();
    const urlButtons = allButtons.filter(
      (b): b is { text: string; url: string } => 'url' in b,
    );
    for (const b of urlButtons) {
      expect(b.url).not.toContain('javascript:');
    }
    // The unsafe URL button should become a truthful no-link callback button instead.
    const openButton = allButtons.find((b) => b.text === 'NO LINK');
    expect(openButton).toBeDefined();
    expect(openButton && 'url' in openButton ? openButton.url : undefined).toBeUndefined();
  });
});
