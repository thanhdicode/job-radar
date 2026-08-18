'use client';

import { AuthGuard } from '@/components/AuthGuard';
import { Shell } from '@/components/Shell';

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
      <div className="grid grid-2">
        <div className="card">
          <div className="card-title">Keyword packs</div>
          <div className="col">
            {KEYWORD_PACKS.map((pack) => (
              <div key={pack.name} className="card" style={{ background: 'var(--bg)', padding: 12 }}>
                <div className="row" style={{ marginBottom: 8 }}>
                  <strong className="mono">{pack.name}</strong>
                  <span className="spacer" />
                  <span className="badge badge-neutral">weight {pack.weight}</span>
                </div>
                <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
                  {pack.keywords.map((kw) => (
                    <span key={kw} className="badge badge-neutral">
                      {kw}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="col">
          <div className="card">
            <div className="card-title">Categories</div>
            <table>
              <thead>
                <tr>
                  <th>Category</th>
                  <th>Description</th>
                </tr>
              </thead>
              <tbody>
                {CATEGORIES.map((c) => (
                  <tr key={c.name}>
                    <td className="mono">{c.name}</td>
                    <td className="muted">{c.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="card">
            <div className="card-title">Scoring weights</div>
            <table>
              <thead>
                <tr>
                  <th>Component</th>
                  <th className="right">Weight</th>
                  <th>Description</th>
                </tr>
              </thead>
              <tbody>
                {SCORING_WEIGHTS.map((w) => (
                  <tr key={w.component}>
                    <td className="mono">{w.component}</td>
                    <td className="right mono">{w.weight}</td>
                    <td className="muted">{w.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="faint" style={{ marginTop: 10, fontSize: 12 }}>
              Weights are illustrative defaults; the authoritative configuration lives in the server.
            </p>
          </div>
        </div>
      </div>
    </Shell>
  );
}
