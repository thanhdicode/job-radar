'use client';

import { useEffect } from 'react';
import { RotateCcw } from 'lucide-react';

/**
 * Route-level error boundary. Catches render/data errors in any child page
 * and renders a recoverable screen instead of a blank page.
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Surface for debugging; production builds keep it console-only (no PII).
    console.error('[jobradar-ui]', error);
  }, [error]);

  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center gap-4 text-center px-6">
      <div className="w-10 h-10 rounded-card border border-accent-critical/40 bg-accent-critical/10 flex items-center justify-center">
        <span className="text-accent-critical font-mono text-lg">!</span>
      </div>
      <div className="space-y-1">
        <p className="font-mono text-sm text-fg-primary">Có lỗi xảy ra khi tải trang.</p>
        <p className="text-xs text-fg-muted max-w-md">
          Lỗi đã được ghi lại. Thử tải lại; nếu vẫn lặp lại, kiểm tra kết nối tới
          máy chủ hoặc đăng nhập lại.
        </p>
      </div>
      <button
        type="button"
        onClick={reset}
        className="flex items-center gap-2 px-3 py-1.5 rounded-ui border border-border bg-bg-surface hover:bg-bg-elevated transition-colors text-xs font-mono text-fg-primary"
      >
        <RotateCcw className="w-3 h-3" />
        Tải lại
      </button>
    </div>
  );
}
