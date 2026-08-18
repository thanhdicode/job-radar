import type { CompiledXRule, RemoteXRule } from './x-types.js';

export interface XRuleReconciliationPlan {
  desired: CompiledXRule[];
  existingManaged: RemoteXRule[];
  unmanaged: RemoteXRule[];
  keep: Array<{ desired: CompiledXRule; remote: RemoteXRule }>;
  add: CompiledXRule[];
  delete: RemoteXRule[];
}

export interface XRuleMutationClient {
  listRules(signal: AbortSignal): Promise<RemoteXRule[]>;
  addRules(rules: readonly CompiledXRule[], signal: AbortSignal): Promise<RemoteXRule[]>;
  deleteRules(ids: readonly string[], signal: AbortSignal): Promise<void>;
}

export function planXRuleReconciliation(
  desired: readonly CompiledXRule[],
  remote: readonly RemoteXRule[],
  namespace: string,
): XRuleReconciliationPlan {
  const prefix = `${namespace}:`;
  const managed = remote.filter((r) => r.tag?.startsWith(prefix));
  const unmanaged = remote.filter((r) => !r.tag?.startsWith(prefix));
  const remoteByTag = new Map<string, RemoteXRule>();
  for (const rule of managed) {
    if (rule.tag) remoteByTag.set(rule.tag, rule);
  }

  const keep: XRuleReconciliationPlan['keep'] = [];
  const add: CompiledXRule[] = [];
  const del: RemoteXRule[] = [];
  const desiredTags = new Set(desired.map((r) => r.tag));

  for (const rule of desired) {
    const existing = remoteByTag.get(rule.tag);
    if (!existing) {
      add.push(rule);
      continue;
    }
    if (existing.value === rule.value) {
      keep.push({ desired: rule, remote: existing });
    } else {
      del.push(existing);
      add.push(rule);
    }
  }

  for (const rule of managed) {
    if (rule.tag && !desiredTags.has(rule.tag)) {
      del.push(rule);
    }
  }

  return {
    desired: [...desired],
    existingManaged: managed,
    unmanaged,
    keep,
    add,
    delete: uniqueById(del),
  };
}

export async function reconcileXRules(
  client: XRuleMutationClient,
  desired: readonly CompiledXRule[],
  namespace: string,
  signal: AbortSignal,
): Promise<XRuleReconciliationPlan> {
  const remote = await client.listRules(signal);
  const plan = planXRuleReconciliation(desired, remote, namespace);
  if (plan.delete.length > 0) {
    await client.deleteRules(plan.delete.map((r) => r.id), signal);
  }
  if (plan.add.length > 0) {
    await client.addRules(plan.add, signal);
  }
  return plan;
}

export function summarizeXRulePlan(plan: XRuleReconciliationPlan): string {
  return [
    `Desired: ${plan.desired.length}`,
    `Existing managed: ${plan.existingManaged.length}`,
    `Keep: ${plan.keep.length}`,
    `Add: ${plan.add.length}`,
    `Delete: ${plan.delete.length}`,
    `Unmanaged untouched: ${plan.unmanaged.length}`,
  ].join('\n');
}

function uniqueById(rules: readonly RemoteXRule[]): RemoteXRule[] {
  const seen = new Set<string>();
  const out: RemoteXRule[] = [];
  for (const rule of rules) {
    if (seen.has(rule.id)) continue;
    seen.add(rule.id);
    out.push(rule);
  }
  return out;
}

