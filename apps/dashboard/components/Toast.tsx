'use client';

import { useToast } from '@/hooks/useToast';
import { CheckCircle, AlertCircle, Info, X } from 'lucide-react';

const VARIANT_STYLES = {
  success: {
    icon: <CheckCircle className="w-4 h-4 text-status-success" />,
    border: 'border-status-success/20',
    bg: 'bg-status-success/10',
  },
  error: {
    icon: <AlertCircle className="w-4 h-4 text-status-error" />,
    border: 'border-status-error/20',
    bg: 'bg-status-error/10',
  },
  info: {
    icon: <Info className="w-4 h-4 text-status-info" />,
    border: 'border-status-info/20',
    bg: 'bg-status-info/10',
  },
};

export function ToastContainer() {
  const { toasts, removeToast } = useToast();

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm">
      {toasts.map((toast) => {
        const style = VARIANT_STYLES[toast.variant];
        return (
          <div
            key={toast.id}
            className={`flex items-center gap-3 px-4 py-3 rounded-ui border ${style.border} ${style.bg} bg-bg-elevated/95 backdrop-blur-sm shadow-modal animate-fade-slide-in`}
          >
            {style.icon}
            <span className="text-xs text-fg-primary flex-1">{toast.message}</span>
            <button
              onClick={() => removeToast(toast.id)}
              className="text-fg-muted hover:text-fg-primary transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
