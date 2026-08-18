import { z } from 'zod';
import type { RemoteXRule, XStreamEvent } from './x-types.js';

const remoteRuleSchema = z.object({
  id: z.string().min(1),
  value: z.string().min(1),
  tag: z.string().optional(),
});

const ruleMetaSchema = z.object({
  sent: z.string().optional(),
  summary: z
    .object({
      created: z.number().optional(),
      not_created: z.number().optional(),
      deleted: z.number().optional(),
      not_deleted: z.number().optional(),
      valid: z.number().optional(),
      invalid: z.number().optional(),
    })
    .optional(),
});

export const xRulesListResponseSchema = z.object({
  data: z.array(remoteRuleSchema).optional(),
  meta: z.object({ result_count: z.number().optional() }).optional(),
});

export const xRuleMutationResponseSchema = z.object({
  data: z.array(remoteRuleSchema).optional(),
  meta: ruleMetaSchema.optional(),
  errors: z.array(z.unknown()).optional(),
});

const xUserSchema = z.object({
  id: z.string().min(1),
  username: z.string().optional(),
  name: z.string().optional(),
});

const xPostSchema = z.object({
  id: z.string().min(1),
  text: z.string(),
  author_id: z.string().optional(),
  created_at: z.string().optional(),
  lang: z.string().optional(),
  conversation_id: z.string().optional(),
  edit_history_tweet_ids: z.array(z.string()).optional(),
});

const xMatchingRuleSchema = z.object({
  id: z.string().min(1),
  tag: z.string().min(1),
});

export const xStreamEventSchema = z.object({
  data: xPostSchema,
  matching_rules: z.array(xMatchingRuleSchema).optional(),
  includes: z
    .object({
      users: z.array(xUserSchema).optional(),
    })
    .optional(),
});

export function parseRulesList(input: unknown): RemoteXRule[] {
  const parsed = xRulesListResponseSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(parsed.error.message);
  }
  return parsed.data.data ?? [];
}

export function parseRuleMutation(input: unknown): RemoteXRule[] {
  const parsed = xRuleMutationResponseSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(parsed.error.message);
  }
  if (parsed.data.errors && parsed.data.errors.length > 0) {
    throw new Error('X rule mutation returned errors');
  }
  return parsed.data.data ?? [];
}

export function parseXStreamEvent(input: unknown): XStreamEvent {
  const parsed = xStreamEventSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(parsed.error.message);
  }
  return parsed.data;
}

