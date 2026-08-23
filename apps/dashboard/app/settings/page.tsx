'use client';

import { AuthGuard } from '@/components/AuthGuard';
import { Shell } from '@/components/Shell';

interface SettingItem {
  label: string;
  value: string;
  hint?: string;
}

interface SettingGroup {
  title: string;
  items: readonly SettingItem[];
}

const GROUPS: readonly SettingGroup[] = [
  {
    title: 'Localization',
    items: [
      { label: 'Timezone', value: 'Asia/Ho_Chi_Minh (UTC+7)', hint: 'All internal timestamps are stored as UTC.' },
      { label: 'Locale', value: 'en-US / vi-VN' },
    ],
  },
  {
    title: 'Alerting',
    items: [
      { label: 'Telegram destination', value: '@jobradar_alerts', hint: 'Channel/chat for HOT/CRITICAL notifications.' },
      { label: 'Alert max age', value: '24 hours', hint: 'Opportunities older than this are not alerted.' },
      { label: 'Min band for alert', value: 'HOT' },
    ],
  },
  {
    title: 'Retention',
    items: [
      { label: 'Observations retention', value: '90 days' },
      { label: 'Raw payload retention', value: '30 days' },
      { label: 'Notification log retention', value: '180 days' },
    ],
  },
  {
    title: 'Enrichment',
    items: [
      { label: 'Author enrichment', value: 'Enabled (bounded, cached)' },
      { label: 'LLM enrichment in alert path', value: 'Disabled', hint: 'No LLM calls in the initial alert path.' },
      { label: 'Source text trust', value: 'Untrusted', hint: 'Source text is treated as untrusted until verified.' },
    ],
  },
];

export default function SettingsPage() {
  return (
    <AuthGuard>
      <SettingsContent />
    </AuthGuard>
  );
}

function SettingsContent() {
  return (
    <Shell title="Settings" subtitle="Control-plane configuration (display only)">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {GROUPS.map((group) => (
          <div key={group.title} className="bg-bg-surface rounded-card border border-border p-5">
            <h3 className="text-xs font-semibold uppercase tracking-tight text-fg-primary mb-4">{group.title}</h3>
            <div className="space-y-4">
              {group.items.map((item) => (
                <div key={item.label}>
                  <dt className="text-[11px] font-mono text-fg-muted uppercase tracking-wider">{item.label}</dt>
                  <dd className="text-sm text-fg-primary mt-0.5">{item.value}</dd>
                  {item.hint && (
                    <p className="text-[11px] text-fg-muted mt-0.5">{item.hint}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <p className="text-fg-muted mt-4 text-xs">
        Settings are read-only in the dashboard. Changes are managed via server configuration and environment variables.
      </p>
    </Shell>
  );
}
