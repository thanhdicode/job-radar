import { z } from 'zod';
import type { ParsedTelegramUpdate, TelegramMessage, TelegramSourceUpdateKind } from './telegram-source-types.js';

const chatTypeSchema = z.enum(['private', 'group', 'supergroup', 'channel']);

const chatSchema = z
  .object({
    id: z.number(),
    type: chatTypeSchema,
    title: z.string().optional(),
    username: z.string().optional(),
    first_name: z.string().optional(),
    last_name: z.string().optional(),
  })
  .passthrough();

const userSchema = z
  .object({
    id: z.number(),
    is_bot: z.boolean().default(false),
    first_name: z.string().optional(),
    last_name: z.string().optional(),
    username: z.string().optional(),
  })
  .passthrough();

const messageSchema: z.ZodType<TelegramMessage> = z
  .object({
    message_id: z.number(),
    date: z.number(),
    chat: chatSchema,
    from: userSchema.optional(),
    sender_chat: chatSchema.optional(),
    text: z.string().optional(),
    caption: z.string().optional(),
    message_thread_id: z.number().optional(),
    forward_from: userSchema.optional(),
    forward_from_chat: chatSchema.optional(),
    reply_to_message: z.lazy(() => messageSchema).optional(),
  })
  .passthrough() as z.ZodType<TelegramMessage>;

const updateSchema = z
  .object({
    update_id: z.number(),
    message: messageSchema.optional(),
    edited_message: messageSchema.optional(),
    channel_post: messageSchema.optional(),
    edited_channel_post: messageSchema.optional(),
    callback_query: z.unknown().optional(),
  })
  .passthrough();

/**
 * Parse and classify a raw Telegram webhook update body.
 *
 * Returns `kind: 'other'` for callback_query / service messages / unsupported
 * update types so the connector can ignore them without crashing.
 */
export function parseTelegramUpdate(raw: unknown): ParsedTelegramUpdate {
  const parsed = updateSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`invalid telegram update: ${parsed.error.message.slice(0, 200)}`);
  }
  const u = parsed.data;
  if (u.message) {
    return { kind: 'message', message: u.message, isEdit: false };
  }
  if (u.channel_post) {
    return { kind: 'channel_post', message: u.channel_post, isEdit: false };
  }
  if (u.edited_message) {
    return { kind: 'edited_message', message: u.edited_message, isEdit: true };
  }
  if (u.edited_channel_post) {
    return { kind: 'edited_channel_post', message: u.edited_channel_post, isEdit: true };
  }
  return { kind: 'other', isEdit: false };
}

export function classifyUpdateKind(value: string): TelegramSourceUpdateKind {
  if (
    value === 'message' ||
    value === 'channel_post' ||
    value === 'edited_message' ||
    value === 'edited_channel_post'
  ) {
    return value;
  }
  return 'other';
}

export { chatTypeSchema };
