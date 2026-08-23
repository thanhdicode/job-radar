'use client';

import { useContext } from 'react';
import { ToastContext } from '@/components/ToastContext';

type ToastVariant = 'success' | 'error' | 'info';

interface ToastContextValue {
  toasts: { id: string; message: string; variant: ToastVariant }[];
  showToast: (message: string, variant?: ToastVariant) => void;
  removeToast: (id: string) => void;
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return { toasts: [], showToast: () => {}, removeToast: () => {} };
  }
  return ctx;
}

export type { ToastVariant, ToastContextValue };
