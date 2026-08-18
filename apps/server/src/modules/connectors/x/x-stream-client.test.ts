import { describe, expect, it } from 'vitest';
import { parseXStreamLine } from './x-stream-client.js';

describe('X stream parser', () => {
  it('parses valid posts and matching rules', () => {
    const frame = parseXStreamLine(JSON.stringify({
      data: {
        id: '123',
        text: 'need a website',
        author_id: 'u1',
        created_at: '2026-08-12T00:00:00Z',
        lang: 'en',
        conversation_id: '123',
        edit_history_tweet_ids: ['111', '123'],
      },
      matching_rules: [{ id: 'rule1', tag: 'jobradar:v1:en:web:01' }],
      includes: { users: [{ id: 'u1', username: 'buyer', name: 'Buyer' }] },
    }), 1024);
    expect(frame.kind).toBe('event');
    if (frame.kind === 'event') {
      expect(frame.event.matching_rules?.[0]?.tag).toBe('jobradar:v1:en:web:01');
    }
  });

  it('handles keepalive malformed missing data and oversized frames', () => {
    expect(parseXStreamLine('', 1024).kind).toBe('keepalive');
    expect(parseXStreamLine('{bad', 1024).kind).toBe('invalid');
    expect(parseXStreamLine(JSON.stringify({ matching_rules: [] }), 1024).kind).toBe('invalid');
    expect(parseXStreamLine('x'.repeat(10), 5).kind).toBe('invalid');
  });
});

