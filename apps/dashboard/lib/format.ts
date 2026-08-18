/**
 * Formatting helpers for the dashboard.
 * Timestamps are handled as UTC internally and rendered with the viewer locale,
 * always showing both a relative and an exact representation.
 */

const RTF = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

const DIVISIONS: ReadonlyArray<{ amount: number; unit: Intl.RelativeTimeFormatUnit }> = [
  { amount: 60, unit: 'second' },
  { amount: 60, unit: 'minute' },
  { amount: 24, unit: 'hour' },
  { amount: 7, unit: 'day' },
  { amount: 4.34524, unit: 'week' },
  { amount: 12, unit: 'month' },
  { amount: Number.POSITIVE_INFINITY, unit: 'year' },
];

export function formatRelative(input: string | number | Date | null | undefined): string {
  if (input === null || input === undefined) return '—';
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return '—';
  let duration = (date.getTime() - Date.now()) / 1000;
  for (const division of DIVISIONS) {
    if (Math.abs(duration) < division.amount) {
      return RTF.format(Math.round(duration), division.unit);
    }
    duration /= division.amount;
  }
  return RTF.format(Math.round(duration), 'year');
}

export function formatExact(input: string | number | Date | null | undefined): string {
  if (input === null || input === undefined) return '—';
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZoneName: 'short',
  });
}

export function formatNumber(value: number | string | null | undefined): string {
  if (value === null || value === undefined) return '—';
  const n = typeof value === 'string' ? Number(value) : value;
  if (Number.isNaN(n)) return '—';
  return n.toLocaleString();
}

/**
 * Escape untrusted text for safe HTML insertion. Social source text is untrusted
 * and must never be rendered as raw HTML.
 */
export function escapeHtml(value: string | null | undefined): string {
  if (value === null || value === undefined) return '';
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function truncate(value: string | null | undefined, max = 120): string {
  if (!value) return '';
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

export function bandClass(band: string | null | undefined): string {
  switch (band) {
    case 'CRITICAL':
      return 'band-critical';
    case 'HOT':
      return 'band-hot';
    case 'WARM':
      return 'band-warm';
    case 'COLD':
      return 'band-cold';
    default:
      return 'band-unknown';
  }
}
