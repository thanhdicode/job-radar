'use client';

import { useCallback, useEffect, useState } from 'react';
import { AuthGuard } from '@/components/AuthGuard';
import { Shell } from '@/components/Shell';
import { PageState, EmptyState } from '@/components/StateViews';
import { RelativeTime } from '@/components/RelativeTime';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { api, ApiRequestError } from '@/lib/api';
import { formatNumber } from '@/lib/format';
import type { DevicesResponse } from '@/lib/types';
import { Smartphone } from 'lucide-react';

export default function DevicesPage() {
  return (
    <AuthGuard>
      <DevicesContent />
    </AuthGuard>
  );
}

function DevicesContent() {
  const [data, setData] = useState<DevicesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.devices();
      setData(res);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Failed to load devices.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const devices = data?.devices ?? [];

  const handlePair = () => {
    setActionMsg('Pairing requests are handled by the Android companion app. Scan the QR from the device.');
  };
  const handleRevoke = (id: string) => {
    setActionMsg(`Revoke for device ${id} must be confirmed server-side. No credentials are exposed here.`);
  };

  return (
    <Shell title="Devices" subtitle="Android bridge devices (pair / revoke)">
      <div className="flex items-center gap-3 mb-4">
        <Button variant="primary" size="sm" icon={<Smartphone className="w-3 h-3" />} onClick={handlePair}>
          + Pair new device
        </Button>
        {actionMsg && (
          <span className="text-fg-muted text-xs">{actionMsg}</span>
        )}
      </div>

      <PageState loading={loading} error={error} empty={!loading && devices.length === 0}>
        {devices.length === 0 ? (
          <EmptyState message="No devices paired yet." />
        ) : (
          <>
            <div className="bg-bg-surface rounded-card border border-border overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-bg-surface/95 backdrop-blur-sm border-b border-border text-fg-muted font-mono uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="py-2.5 px-4">Device</th>
                      <th className="py-2.5 px-4">Model</th>
                      <th className="py-2.5 px-4">Android</th>
                      <th className="py-2.5 px-4">App</th>
                      <th className="py-2.5 px-4">Capability</th>
                      <th className="py-2.5 px-4">Enabled</th>
                      <th className="py-2.5 px-4">Last seen</th>
                      <th className="py-2.5 px-4">Last event</th>
                      <th className="py-2.5 px-4 text-right">Notifications</th>
                      <th className="py-2.5 px-4">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50 font-sans">
                    {devices.map((d) => {
                      const revoked = d.revoked_at !== null;
                      return (
                        <tr key={d.id} className="hover:bg-bg-elevated/50 transition-colors duration-100">
                          <td className="py-3 px-4">
                            <div className="font-mono text-fg-primary">{d.device_name ?? d.id}</div>
                            {d.credential_prefix && (
                              <div className="text-fg-faint font-mono text-[11px]">
                                {d.credential_prefix}••••
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-fg-muted">{d.device_model ?? '—'}</td>
                          <td className="py-3 px-4 font-mono text-fg-secondary">{d.android_version ?? '—'}</td>
                          <td className="py-3 px-4 font-mono text-fg-secondary">{d.app_version ?? '—'}</td>
                          <td className="py-3 px-4">
                            <Badge variant="neutral">{d.capability_level ?? '—'}</Badge>
                          </td>
                          <td className="py-3 px-4">
                            {revoked ? (
                              <Badge variant="error">revoked</Badge>
                            ) : d.enabled ? (
                              <Badge variant="success">enabled</Badge>
                            ) : (
                              <Badge variant="neutral">disabled</Badge>
                            )}
                          </td>
                          <td className="py-3 px-4 text-fg-muted font-mono text-[11px]">
                            <RelativeTime value={d.last_seen_at} tick={false} />
                          </td>
                          <td className="py-3 px-4 text-fg-muted font-mono text-[11px]">
                            <RelativeTime value={d.last_event_at} tick={false} />
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-fg-primary tabular-nums">
                            {formatNumber(d.notification_count)}
                          </td>
                          <td className="py-3 px-4">
                            <Button variant="danger" size="sm" disabled={revoked} onClick={() => handleRevoke(d.id)}>
                              Revoke
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
            <p className="text-fg-muted mt-3 text-xs">
              Only credential prefixes are shown. Full credentials never reach the dashboard.
            </p>
          </>
        )}
      </PageState>
    </Shell>
  );
}
