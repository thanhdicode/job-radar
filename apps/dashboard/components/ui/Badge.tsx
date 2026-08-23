import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type BadgeVariant =
  | 'critical'
  | 'hot'
  | 'review'
  | 'store'
  | 'success'
  | 'warning'
  | 'error'
  | 'info'
  | 'live'
  | 'neutral';

interface BadgeProps {
  variant?: BadgeVariant;
  children: ReactNode;
  pulse?: boolean;
  className?: string;
}

const VARIANT_STYLES: Record<BadgeVariant, string> = {
  critical: 'bg-band-critical/10 text-band-critical border-band-critical/20',
  hot: 'bg-band-hot/10 text-band-hot border-band-hot/20',
  review: 'bg-band-review/10 text-band-review border-band-review/20',
  store: 'bg-band-store/10 text-band-store border-band-store/20',
  success: 'bg-status-success/10 text-status-success border-status-success/20',
  warning: 'bg-status-warning/10 text-status-warning border-status-warning/20',
  error: 'bg-status-error/10 text-status-error border-status-error/20',
  info: 'bg-status-info/10 text-status-info border-status-info/20',
  live: 'bg-status-live/10 text-status-live border-status-live/20',
  neutral: 'bg-bg-elevated text-fg-secondary border-border',
};

export function Badge({ variant = 'neutral', children, pulse = false, className }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 px-2 py-0.5 rounded-pill text-[10px] font-medium border',
        VARIANT_STYLES[variant],
        className,
      )}
    >
      {pulse && (
        <span className="relative flex h-1.5 w-1.5">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-current opacity-40" />
          <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-current" />
        </span>
      )}
      {children}
    </span>
  );
}
