'use client';

import { useEffect, useState } from 'react';
import { formatExact, formatRelative } from '@/lib/format';

interface RelativeTimeProps {
  value: string | number | Date | null | undefined;
  /** Update the relative label on an interval so it stays fresh. */
  tick?: boolean;
}

/**
 * Renders a timestamp as "relative (exact)" — e.g. "3 hours ago (Aug 12, 2026, 14:03 UTC)".
 * Falls back to a plain em dash when the value is missing or invalid.
 */
export function RelativeTime({ value, tick = true }: RelativeTimeProps) {
  // Re-render periodically so the relative label stays fresh.
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!tick) return;
    const id = setInterval(() => setTick((n) => n + 1), 30_000);
    return () => clearInterval(id);
  }, [tick]);

  const relative = formatRelative(value);
  const exact = formatExact(value);

  if (relative === '—') {
    return <span className="text-fg-faint">—</span>;
  }

  return (
    <span title={exact} className="whitespace-nowrap">
      {relative}{' '}
      <span className="text-fg-faint">({exact})</span>
    </span>
  );
}
