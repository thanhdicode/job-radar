import { describe, expect, it } from 'vitest';
import { compileXRules, lintXRule } from './x-rule-compiler.js';
import { countRawXPhrases, X_RULE_FAMILIES } from './x-rule-definitions.js';

describe('X rule compiler', () => {
  it('compiles deterministic safe namespaced rules', () => {
    const a = compileXRules(X_RULE_FAMILIES, {
      namespace: 'jobradar',
      maxRuleLength: 1024,
      includeRetweets: false,
      includeReplies: true,
      languageMode: 'hint',
    });
    const b = compileXRules(X_RULE_FAMILIES, {
      namespace: 'jobradar',
      maxRuleLength: 1024,
      includeRetweets: false,
      includeReplies: true,
      languageMode: 'hint',
    });
    expect(a).toEqual(b);
    expect(countRawXPhrases()).toBeGreaterThan(a.length);
    expect(a.length).toBeGreaterThanOrEqual(8);
    expect(a.every((r) => r.tag.startsWith('jobradar:v1:'))).toBe(true);
    expect(a.every((r) => r.value.includes('-is:retweet'))).toBe(true);
    expect(Math.max(...a.map((r) => r.charCount))).toBeLessThanOrEqual(1024);
  });

  it('rejects overlong rules', () => {
    expect(() =>
      compileXRules(
        [{ language: 'en', category: 'web', phrases: ['looking for someone to build a website'] }],
        {
          namespace: 'jobradar',
          maxRuleLength: 20,
          includeRetweets: false,
          includeReplies: true,
          languageMode: 'none',
        },
      ),
    ).toThrow(/exceeds/);
  });

  it('rejects dangerous broad rules', () => {
    expect(lintXRule('developer').ok).toBe(false);
    expect(lintXRule('"need a website" -is:retweet').ok).toBe(true);
  });
});

