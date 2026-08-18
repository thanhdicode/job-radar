import { describe, expect, it } from 'vitest';
import type { CompiledXRule, RemoteXRule } from './x-types.js';
import { planXRuleReconciliation } from './x-rule-reconciler.js';

const desired: CompiledXRule[] = [
  {
    localId: 'en:web:01',
    tag: 'jobradar:v1:en:web:01',
    value: '("need a website") -is:retweet',
    language: 'en',
    category: 'web',
    broadness: 'narrow',
    charCount: 30,
    phrases: ['need a website'],
  },
  {
    localId: 'vi:web:01',
    tag: 'jobradar:v1:vi:web:01',
    value: '("cần làm website") -is:retweet',
    language: 'vi',
    category: 'web',
    broadness: 'narrow',
    charCount: 32,
    phrases: ['cần làm website'],
  },
];

describe('X rule reconciliation plan', () => {
  it('adds all desired when no remote rules exist', () => {
    const plan = planXRuleReconciliation(desired, [], 'jobradar');
    expect(plan.add).toHaveLength(2);
    expect(plan.delete).toHaveLength(0);
  });

  it('keeps identical rules with zero mutation', () => {
    const remote = desired.map((r, i) => ({ id: `r${i}`, tag: r.tag, value: r.value }));
    const plan = planXRuleReconciliation(desired, remote, 'jobradar');
    expect(plan.keep).toHaveLength(2);
    expect(plan.add).toHaveLength(0);
    expect(plan.delete).toHaveLength(0);
  });

  it('does minimal add/delete for missing obsolete and changed managed rules', () => {
    const remote: RemoteXRule[] = [
      { id: 'old', tag: 'jobradar:v1:old:web:01', value: '("old rule")' },
      { id: 'changed', tag: desired[0]!.tag, value: '("changed") -is:retweet' },
      { id: 'foreign', tag: 'otherapp:v1:x', value: '("need a website")' },
    ];
    const plan = planXRuleReconciliation(desired, remote, 'jobradar');
    expect(plan.add.map((r) => r.tag)).toEqual([desired[0]!.tag, desired[1]!.tag]);
    expect(plan.delete.map((r) => r.id).sort()).toEqual(['changed', 'old']);
    expect(plan.unmanaged.map((r) => r.id)).toEqual(['foreign']);
  });
});

