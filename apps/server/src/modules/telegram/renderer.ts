import type { NotificationIntent, ExternalOpenAction } from '@job-radar/contracts';

const SAFE_URL_SCHEMES = ['http:', 'https:'];

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function isSafeUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return SAFE_URL_SCHEMES.includes(u.protocol);
  } catch {
    return false;
  }
}

export function sanitizeOpenAction(action: ExternalOpenAction): {
  label: string;
  url: string | null;
} {
  if (action.kind === 'url' && isSafeUrl(action.url)) {
    return { label: 'OPEN POST', url: action.url };
  }
  if (action.kind === 'android_notification') {
    return { label: 'OPEN (Android)', url: null };
  }
  return { label: 'NO LINK', url: null };
}

export interface RenderedMessage {
  text: string;
  replyMarkup: { inline_keyboard: RenderedButton[][] };
}

export type RenderedButton =
  | { text: string; url: string }
  | { text: string; callback_data: string };

export function renderAlert(intent: NotificationIntent): RenderedMessage {
  const bandEmoji: Record<string, string> = {
    CRITICAL: '🔥',
    HOT: '⚡',
    REVIEW: '📋',
    STORE_ONLY: '📦',
  };
  const emoji = bandEmoji[intent.band] ?? '📋';
  const lines: string[] = [];

  lines.push(`${emoji} <b>${escapeHtml(intent.band)} lead</b> — score ${intent.score}/100`);
  lines.push('');

  lines.push(
    `🛰️ ${escapeHtml(intent.connectorType)} · source <code>${escapeHtml(intent.sourceId)}</code>`,
  );
  lines.push(`🕒 detected ${escapeHtml(intent.createdAt.toISOString())}`);
  if (intent.sourcePublishedAt) {
    lines.push(`🗓️ published ${escapeHtml(intent.sourcePublishedAt.toISOString())}`);
  }

  if (intent.community?.name) {
    lines.push(`📍 ${escapeHtml(intent.community.name)}`);
  }
  if (intent.author?.username) {
    lines.push(`👤 @${escapeHtml(intent.author.username)}`);
  }

  lines.push('');
  const excerpt = intent.textOriginal.length > 800 ? intent.textOriginal.slice(0, 800) + '…' : intent.textOriginal;
  lines.push(`<blockquote>${escapeHtml(excerpt)}</blockquote>`);

  if (intent.matchedEvidence.length > 0) {
    lines.push('');
    lines.push('🔍 Matched: ' + intent.matchedEvidence.map(escapeHtml).join(', '));
  }

  lines.push('');
  lines.push(`🆔 <code>${escapeHtml(intent.opportunityId)}</code>`);

  const text = lines.join('\n');

  const open = sanitizeOpenAction(intent.openAction);
  const row1: RenderedButton[] = [];
  if (open.url) {
    row1.push({ text: open.label, url: open.url });
  } else {
    row1.push({ text: open.label, callback_data: `noop|${intent.opportunityId}` });
  }
  row1.push({ text: 'COPY REPLY', callback_data: `copy|${intent.opportunityId}` });
  row1.push({ text: 'SAVE', callback_data: `save|${intent.opportunityId}` });

  const row2: RenderedButton[] = [
    { text: 'NOT RELEVANT', callback_data: `notrel|${intent.opportunityId}` },
    { text: 'CONTACTED', callback_data: `contacted|${intent.opportunityId}` },
  ];

  return {
    text,
    replyMarkup: { inline_keyboard: [row1, row2] },
  };
}
