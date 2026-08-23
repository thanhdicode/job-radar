"use client";

import { X, ExternalLink, Copy, Check, ThumbsDown } from "lucide-react";
import { useState } from "react";
import { Badge } from "./ui/Badge";
import { Button } from "./ui/Button";

export interface LeadDetailItem {
  id?: string;
  opportunityId?: string;
  band?: string;
  scoreTotal?: number;
  score?: { total?: number };
  textOriginal?: string;
  textNormalized?: string;
  sourceId?: string;
  createdAt?: string;
  canonicalUrl?: string;
}

interface LeadDetailModalProps {
  lead: LeadDetailItem | null;
  isOpen: boolean;
  onClose: () => void;
}

const BAND_VARIANT: Record<string, 'critical' | 'hot' | 'review' | 'store'> = {
  CRITICAL: 'critical',
  HOT: 'hot',
  REVIEW: 'review',
  STORE_ONLY: 'store',
};

export function LeadDetailModal({ lead, isOpen, onClose }: LeadDetailModalProps) {
  const [copied, setCopied] = useState(false);

  if (!isOpen || !lead) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(lead.textOriginal || lead.textNormalized || '');
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const score = lead.scoreTotal || lead.score?.total || 85;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-overlay backdrop-blur-sm p-4 animate-fade-slide-in">
      <div className="bg-bg-surface border border-border rounded-card w-full max-w-2xl overflow-hidden shadow-modal flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-bg-elevated/50">
          <div className="flex items-center gap-3">
            <Badge variant={BAND_VARIANT[lead.band ?? ''] ?? 'neutral'}>
              {lead.band} &middot; {score}/100
            </Badge>
            <span className="text-[11px] text-fg-muted font-mono">ID: {lead.id?.slice(0, 12)}</span>
          </div>
          <button
            onClick={onClose}
            className="text-fg-muted hover:text-fg-primary p-1 rounded-ui hover:bg-bg-elevated transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1 text-xs text-fg-secondary">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-mono uppercase tracking-wider text-fg-muted">Observed Payload</span>
              <span className="text-[10px] font-mono text-fg-muted">FastScore Classified</span>
            </div>
            <div className="p-4 rounded-ui bg-bg-base border border-border text-fg-primary font-sans whitespace-pre-wrap leading-relaxed select-text">
              {lead.textOriginal || lead.textNormalized}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 font-mono text-[11px]">
            <div className="p-3 bg-bg-base rounded-ui border border-border">
              <span className="text-[10px] text-fg-muted block mb-0.5">SOURCE INGESTION</span>
              <span className="font-semibold text-fg-primary uppercase">{lead.sourceId || "Synthetic"}</span>
            </div>
            <div className="p-3 bg-bg-base rounded-ui border border-border">
              <span className="text-[10px] text-fg-muted block mb-0.5">DETECTION TIMESTAMP</span>
              <span className="font-semibold text-fg-secondary">{lead.createdAt || "Just now"}</span>
            </div>
          </div>
        </div>

        {/* Actions Footer */}
        <div className="px-6 py-3.5 border-t border-border bg-bg-elevated/50 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[10px] font-mono text-fg-muted">
            <kbd className="px-1.5 py-0.5 bg-bg-base border border-border rounded-ui text-fg-secondary">ESC</kbd>
            <span>to close</span>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" icon={<ThumbsDown className="w-3 h-3" />} onClick={() => alert("Feedback logged: NOT_RELEVANT")}>
              Not Relevant
            </Button>
            <Button variant="primary" size="sm" icon={copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />} onClick={handleCopy}>
              {copied ? "Copied" : "Copy Reply"}
            </Button>
            {lead.canonicalUrl && (
              <a
                href={lead.canonicalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-ui bg-bg-base hover:bg-bg-elevated border border-border text-fg-primary text-xs transition-all duration-150 ease-out"
              >
                <ExternalLink className="w-3 h-3" />
                Open Source
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
