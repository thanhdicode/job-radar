import { z } from 'zod';
import {
  DiscordOp,
  type AdmittedDiscordMessage,
  type DiscordDispatchEvent,
  type DiscordDispatchName,
  type DiscordGatewayEvent,
  type DiscordHelloEvent,
  type DiscordMessage,
} from './discord-types.js';

const authorSchema = z
  .object({
    id: z.string().min(1),
    username: z.string().optional(),
    global_name: z.string().optional(),
    bot: z.boolean().default(false),
  })
  .passthrough();

const messageSchema: z.ZodType<DiscordMessage> = z
  .object({
    id: z.string().min(1),
    channel_id: z.string().min(1),
    guild_id: z.string().optional(),
    author: authorSchema,
    content: z.string().default(''),
    timestamp: z.string(),
    webhook_id: z.string().optional(),
    thread: z
      .object({ id: z.string(), name: z.string() })
      .passthrough()
      .optional(),
    referenced_message: z.lazy(() => messageSchema).optional(),
    edited_timestamp: z.string().nullable().optional(),
  })
  .passthrough() as z.ZodType<DiscordMessage>;

const gatewayEventSchema = z
  .object({
    op: z.number(),
    s: z.number().nullable().optional(),
    t: z.string().nullable().optional(),
    d: z.unknown().optional(),
  })
  .passthrough();

export function parseGatewayEvent(raw: unknown): DiscordGatewayEvent {
  const parsed = gatewayEventSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`invalid gateway event: ${parsed.error.message.slice(0, 200)}`);
  }
  return parsed.data;
}

export function parseHelloEvent(evt: DiscordGatewayEvent): DiscordHelloEvent {
  if (evt.op !== DiscordOp.HELLO) {
    throw new Error(`expected HELLO (op=10), got op=${evt.op}`);
  }
  const data = z
    .object({ heartbeat_interval: z.number() })
    .passthrough()
    .safeParse(evt.d);
  if (!data.success) {
    throw new Error(`invalid HELLO data: ${data.error.message.slice(0, 200)}`);
  }
  return { op: DiscordOp.HELLO, d: data.data };
}

export function parseDispatchEvent(evt: DiscordGatewayEvent): DiscordDispatchEvent {
  if (evt.op !== DiscordOp.DISPATCH) {
    throw new Error(`expected DISPATCH (op=0), got op=${evt.op}`);
  }
  if (typeof evt.t !== 'string') {
    throw new Error('DISPATCH event missing t (event name)');
  }
  return { op: DiscordOp.DISPATCH, s: evt.s ?? null, t: evt.t, d: evt.d };
}

export function classifyDispatch(name: string): DiscordDispatchName {
  if (
    name === 'READY' ||
    name === 'RESUMED' ||
    name === 'MESSAGE_CREATE' ||
    name === 'MESSAGE_UPDATE' ||
    name === 'MESSAGE_DELETE'
  ) {
    return name;
  }
  return 'other';
}

export function parseReadyData(data: unknown): { sessionId: string; botUserId: string } {
  const parsed = z
    .object({
      v: z.number(),
      session_id: z.string().min(1),
      user: z.object({ id: z.string().min(1), username: z.string() }).passthrough(),
    })
    .passthrough()
    .safeParse(data);
  if (!parsed.success) {
    throw new Error(`invalid READY data: ${parsed.error.message.slice(0, 200)}`);
  }
  return { sessionId: parsed.data.session_id, botUserId: parsed.data.user.id };
}

export function parseMessage(data: unknown): DiscordMessage {
  const parsed = messageSchema.safeParse(data);
  if (!parsed.success) {
    throw new Error(`invalid MESSAGE data: ${parsed.error.message.slice(0, 200)}`);
  }
  return parsed.data;
}

export function buildAdmittedDiscordMessage(
  msg: DiscordMessage,
  opts: {
    channelName?: string | undefined;
    guildName?: string | undefined;
    isEdit: boolean;
  },
): AdmittedDiscordMessage {
  const publishedMs = Date.parse(msg.timestamp);
  const publishedAt = Number.isFinite(publishedMs) ? new Date(publishedMs) : new Date();
  return {
    messageId: msg.id,
    channelId: msg.channel_id,
    guildId: msg.guild_id ?? '',
    channelName: opts.channelName,
    guildName: opts.guildName,
    threadId: msg.thread?.id,
    threadName: msg.thread?.name,
    content: msg.content,
    authorId: msg.author.id,
    authorUsername: msg.author.username,
    authorGlobalName: msg.author.global_name,
    authorIsBot: msg.author.bot ?? false,
    isWebhook: Boolean(msg.webhook_id),
    publishedAt,
    isEdit: opts.isEdit,
    replyToMessageId: msg.referenced_message?.id,
  };
}
