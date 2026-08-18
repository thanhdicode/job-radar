'use client';

import { useCallback, useEffect, useState } from 'react';
import { AuthGuard } from '@/components/AuthGuard';
import { Shell } from '@/components/Shell';
import { PageState } from '@/components/StateViews';
import { RelativeTime } from '@/components/RelativeTime';
import { api, ApiRequestError } from '@/lib/api';
import { formatNumber } from '@/lib/format';
import type { DevicesResponse } from '@/lib/types';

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

  // Pair/revoke are placeholder handlers: the control-plane dashboard only
  // surfaces these actions; the actual bridge operations are performed by the
  // server/Android companion. No device credentials are handled in the browser.
  const handlePair = () => {
    setActionMsg('Pairing requests are handled by the Android companion app. Scan the QR from the device.');
  };
  const handleRevoke = (id: string) => {
    setActionMsg(`Revoke for device ${id} must be confirmed server-side. No credentials are exposed here.`);
  };

  return (
    <Shell title="Devices" subtitle="Android bridge devices (pair / revoke)">
      <div style={{ marginBottom: 12 }}>
        <button type="button" className="btn btn-primary btn-sm" onClick={handlePair}>
          + Pair new device
        </button>
        {actionMsg ? (
          <span className="muted" style={{ marginLeft: 12, fontSize: 12.5 }}>
            {actionMsg}
          </span>
        ) : null}
      </div>

      <PageState loading={loading} error={error} empty={!loading && devices.length === 0}>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Device</th>
                <th>Model</th>
                <th>Android</th>
                <th>App</th>
                <th>Capability</th>
                <th>Enabled</th>
                <th>Last seen</th>
                <th>Last event</th>
                <th className="right">Notifications</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {devices.map((d) => {
                const revoked = d.revoked_at !== null;
                return (
                  <tr key={d.id}>
                    <td>
                      <div className="mono">{d.device_name ?? d.id}</div>
                      {d.credential_prefix ? (
                        <div className="faint mono" style={{ fontSize: 11 }}>
                          {d.credential_prefix}••••
                        </div>
                      ) : null}
                    </td>
                    <td className="muted">{d.device_model ?? '—'}</td>
                    <td className="mono">{d.android_version ?? '—'}</td>
                    <td className="mono">{d.app_version ?? '—'}</td>
                    <td>
                      <span className="badge badge-neutral">{d.capability_level ?? '—'}</span>
                    </td>
                    <td>
                      {revoked ? (
                        <span className="badge badge-danger">revoked</span>
                      ) : d.enabled ? (
                        <span className="badge badge-ok">enabled</span>
                      ) : (
                        <span className="badge badge-neutral">disabled</span>
                      )}
                    </td>
                    <td><RelativeTime value={d.last_seen_at} tick={false} /></td>
                    <td><RelativeTime value={d.last_event_at} tick={false} /></td>
                    <td className="right mono">{formatNumber(d.notification_count)}</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        disabled={revoked}
                        onClick={() => handleRevoke(d.id)}
                      >
                        Revoke
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="faint" style={{ marginTop: 12, fontSize: 12 }}>
          Only credential prefixes are shown. Full credentials never reach the dashboard.
        </p>
      </PageState>
    </Shell>
  );
}
