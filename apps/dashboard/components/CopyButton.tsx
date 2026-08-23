'use client';

import { useState } from 'react';
import { Button } from './ui/Button';

interface CopyButtonProps {
  text: string;
  label?: string;
}

/**
 * Copy-to-clipboard button used by the reply templates page.
 * Uses the async Clipboard API with a legacy fallback.
 */
export function CopyButton({ text, label = 'Copy' }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // no-op: clipboard may be unavailable; do not surface raw errors
    }
  };

  return (
    <Button variant="secondary" size="sm" onClick={handleCopy} aria-label={`Copy ${label}`}>
      {copied ? 'Copied ✓' : 'Copy'}
    </Button>
  );
}
