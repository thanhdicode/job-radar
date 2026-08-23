import type { ReactNode } from 'react';
import { Sparkline } from './charts/Sparkline';
import { cn } from '@/lib/utils';

interface MetricCardProps {
  label: string;
  value: string | number;
  sublabel?: string;
  icon?: ReactNode;
  trend?: { value: string; positive?: boolean };
  sparkColor?: string;
  sparkData?: number[];
  badge?: ReactNode;
  className?: string;
}

export function MetricCard({
  label,
  value,
  sublabel,
  icon,
  trend,
  sparkColor = '#8B5CF6',
  sparkData,
  badge,
  className,
}: MetricCardProps) {
  return (
    <div className={cn('bg-bg-surface p-4 rounded-card border border-border card-hover flex flex-col justify-between', className)}>
      <div className="flex items-center justify-between text-fg-muted mb-2">
        <div className="flex items-center gap-2">
          {icon && (
            <div className="w-5 h-5 rounded-ui bg-accent-muted flex items-center justify-center">
              {icon}
            </div>
          )}
          <span className="text-[10px] font-mono font-semibold uppercase tracking-wider">{label}</span>
        </div>
        {badge}
      </div>
      <div className="text-3xl font-bold font-mono text-fg-primary tracking-tight tabular-nums">{value}</div>
      <div className="flex items-center justify-between mt-2">
        {sublabel && <div className="text-[11px] text-fg-muted font-mono">{sublabel}</div>}
        {trend && (
          <span className={cn(
            'text-[10px] font-mono font-medium px-1.5 py-0.5 rounded-pill',
            trend.positive ? 'bg-status-success/10 text-status-success' : 'bg-status-error/10 text-status-error',
          )}>
            {trend.positive ? '↑' : '↓'} {trend.value}
          </span>
        )}
      </div>
      <div className="mt-3 -mx-1">
        <Sparkline data={sparkData} color={sparkColor} />
      </div>
    </div>
  );
}
