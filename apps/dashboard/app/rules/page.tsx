'use client';

import { AuthGuard } from '@/components/AuthGuard';
import { Shell } from '@/components/Shell';
import { Badge } from '@/components/ui/Badge';

interface KeywordPack {
  name: string;
  weight: number;
  keywords: readonly string[];
}

interface CategoryDef {
  name: string;
  description: string;
}

interface ScoringWeight {
  component: string;
  weight: number;
  description: string;
}

const KEYWORD_PACKS: readonly KeywordPack[] = [
  {
    name: 'job-seeking',
    weight: 3,
    keywords: ['tìm việc', 'tuyển dụng', 'hiring', 'job', 'việc làm', 'freelance', 'contract'],
  },
  {
    name: 'urgent',
    weight: 2,
    keywords: ['gấp', 'urgent', 'asap', 'cần gấp', 'immediately'],
  },
  {
    name: 'remote',
    weight: 1,
    keywords: ['remote', 'từ xa', 'wfh', 'work from home', 'hybrid'],
  },
  {
    name: 'tech-stack',
    weight: 2,
    keywords: ['react', 'node', 'python', 'golang', 'aws', 'kubernetes', 'postgres'],
  },
];

const CATEGORIES: readonly CategoryDef[] = [
  { name: 'engineering', description: 'Software, infrastructure, and data roles.' },
  { name: 'design', description: 'Product, UX/UI, and brand design roles.' },
  { name: 'marketing', description: 'Growth, content, and performance marketing.' },
  { name: 'operations', description: 'People, finance, and back-office roles.' },
];

const SCORING_WEIGHTS: readonly ScoringWeight[] = [
  { component: 'keyword_match', weight: 40, description: 'Weighted keyword pack hits in canonical text.' },
  { component: 'author_signal', weight: 15, description: 'Recruiter / hiring-manager handle heuristics.' },
  { component: 'recency', weight: 20, description: 'Decays with time since first published.' },
  { component: 'source_reliability', weight: 15, description: 'Per-connector historical alert precision.' },
  { component: 'engagement', weight: 10, description: 'Light engagement signal where available.' },
];

export default function RulesPage() {
  return (
    <AuthGuard>
      <RulesContent />
    </AuthGuard>
  );
}

function RulesContent() {
  return (
    <Shell title="Rules" subtitle="Keyword packs, categories, and scoring weights (read-only)">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Keyword Packs */}
        <div className="bg-bg-surface rounded-card border border-border p-5">
          <h3 className="text-xs font-semibold uppercase tracking-tight text-fg-primary mb-4">Keyword packs</h3>
          <div className="space-y-3">
            {KEYWORD_PACKS.map((pack) => (
              <div key={pack.name} className="bg-bg-base rounded-ui p-3 border border-border">
                <div className="flex items-center justify-between mb-2">
                  <strong className="font-mono text-fg-primary text-xs">{pack.name}</strong>
                  <Badge variant="neutral">weight {pack.weight}</Badge>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {pack.keywords.map((kw) => (
                    <Badge key={kw} variant="neutral">{kw}</Badge>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Categories + Scoring */}
        <div className="space-y-5">
          <div className="bg-bg-surface rounded-card border border-border p-5">
            <h3 className="text-xs font-semibold uppercase tracking-tight text-fg-primary mb-4">Categories</h3>
            <div className="overflow-hidden rounded-ui border border-border">
              <table className="w-full text-left text-xs">
                <thead className="bg-bg-elevated/50 text-fg-muted font-mono uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="py-2 px-3">Category</th>
                    <th className="py-2 px-3">Description</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {CATEGORIES.map((c) => (
                    <tr key={c.name} className="hover:bg-bg-elevated/30 transition-colors">
                      <td className="py-2 px-3 font-mono text-fg-primary">{c.name}</td>
                      <td className="py-2 px-3 text-fg-muted">{c.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-bg-surface rounded-card border border-border p-5">
            <h3 className="text-xs font-semibold uppercase tracking-tight text-fg-primary mb-4">Scoring weights</h3>
            <div className="overflow-hidden rounded-ui border border-border">
              <table className="w-full text-left text-xs">
                <thead className="bg-bg-elevated/50 text-fg-muted font-mono uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="py-2 px-3">Component</th>
                    <th className="py-2 px-3 text-right">Weight</th>
                    <th className="py-2 px-3">Description</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {SCORING_WEIGHTS.map((w) => (
                    <tr key={w.component} className="hover:bg-bg-elevated/30 transition-colors">
                      <td className="py-2 px-3 font-mono text-fg-primary">{w.component}</td>
                      <td className="py-2 px-3 text-right font-mono text-fg-secondary tabular-nums">{w.weight}</td>
                      <td className="py-2 px-3 text-fg-muted">{w.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-fg-muted mt-3 text-xs">
              Weights are illustrative defaults; the authoritative configuration lives in the server.
            </p>
          </div>
        </div>
      </div>
    </Shell>
  );
}
