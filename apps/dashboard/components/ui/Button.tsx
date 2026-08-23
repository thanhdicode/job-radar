import type { ReactNode, ButtonHTMLAttributes } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
  children?: ReactNode;
}

const VARIANT_STYLES: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-accent-foreground hover:bg-accent-hover active:scale-[0.98] border-transparent',
  secondary: 'bg-bg-surface border border-border text-fg-primary hover:border-border-hover hover:bg-bg-elevated',
  ghost: 'text-fg-secondary hover:text-fg-primary hover:bg-bg-elevated border-transparent',
  danger: 'text-status-error hover:bg-status-error/10 border border-status-error/20 hover:border-status-error/30',
};

const SIZE_STYLES: Record<ButtonSize, string> = {
  sm: 'h-7 px-2.5 text-[11px]',
  md: 'h-8 px-3 text-xs',
  lg: 'h-10 px-4 text-sm',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  icon,
  children,
  className,
  disabled,
  ...props
}: ButtonProps) {
  return (
    <button
      className={cn(
        'inline-flex items-center justify-center gap-1.5 rounded-ui font-medium transition-all duration-150 ease-out',
        VARIANT_STYLES[variant],
        SIZE_STYLES[size],
        (disabled || loading) && 'pointer-events-none opacity-70',
        className,
      )}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? <Loader2 className="w-3 h-3 animate-spin" /> : icon ? <span className="w-3 h-3 shrink-0">{icon}</span> : null}
      {children}
    </button>
  );
}
