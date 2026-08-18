import type { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { createHash } from 'node:crypto';

/**
 * Repository for Android companion devices, pairing tokens, and notification events.
 * All credential/token values are stored as opaque hashes — raw values are never persisted.
 */

export interface AndroidDevice {
  id: string;
  workspaceId: string;
  deviceName: string;
  credentialHash: string;
  credentialPrefix: string;
  appVersion: string | null;
  androidVersion: string | null;
  deviceModel: string | null;
  capabilityLevel: string;
  enabled: boolean;
  lastSeenAt: string | null;
  lastEventAt: string | null;
  notificationCount: number;
  revokedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PairingTokenRow {
  id: string;
  workspaceId: string;
  tokenHash: string;
  displayCode: string;
  deviceId: string | null;
  usedAt: string | null;
  expiresAt: string;
  createdAt: string;
}

export interface NotificationEventRow {
  id: string;
  workspaceId: string;
  deviceId: string;
  eventId: string;
  packageName: string;
  notificationKey: string | null;
  postTime: string;
  receivedAt: string;
  title: string | null;
  text: string | null;
  bigText: string | null;
  subText: string | null;
  summaryText: string | null;
  category: string | null;
  groupKey: string | null;
  channelId: string | null;
  isGroupSummary: boolean;
  hasContentIntent: boolean;
  hasDeleteIntent: boolean;
  extrasKeys: string[] | null;
  payloadHash: string;
  state: string;
  sourceEventId: string | null;
  opportunityId: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreatePairingTokenInput {
  workspaceId: string;
  ttlSeconds: number;
}

export interface CreateDeviceInput {
  workspaceId: string;
  deviceName: string;
  appVersion?: string;
  androidVersion?: string;
  deviceModel?: string;
  capabilityLevel: string;
}

function hashSecret(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function generateCredential(): { credential: string; hash: string; prefix: string } {
  const raw = `jrd_${randomUUID().replace(/-/g, '')}`;
  return {
    credential: raw,
    hash: hashSecret(raw),
    prefix: raw.slice(0, 12) + '…',
  };
}

function generatePairingCode(): { code: string; hash: string; displayCode: string } {
  // 8-char alphanumeric display code for the UI
  const bytes = randomUUID().replace(/-/g, '');
  const displayCode = bytes.slice(0, 8).toUpperCase();
  // Full code sent by the device
  const code = `jrp_${bytes}`;
  return { code, hash: hashSecret(code), displayCode };
}

export class AndroidBridgeRepository {
  constructor(private readonly pool: Pool) {}

  // --- Pairing ---

  async createPairingToken(input: CreatePairingTokenInput): Promise<{
    token: PairingTokenRow;
    code: string;
    displayCode: string;
  }> {
    const { code, hash, displayCode } = generatePairingCode();
    const id = randomUUID();
    const expiresAt = new Date(Date.now() + input.ttlSeconds * 1000).toISOString();
    const res = await this.pool.query<PairingTokenRow>(
      `INSERT INTO android_pairing_tokens (id, workspace_id, token_hash, display_code, expires_at)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [id, input.workspaceId, hash, displayCode, expiresAt],
    );
    return { token: res.rows[0]!, code, displayCode };
  }

  async consumePairingToken(
    workspaceId: string,
    pairingCode: string,
  ): Promise<PairingTokenRow> {
    const hash = hashSecret(pairingCode);
    const res = await this.pool.query<PairingTokenRow>(
      `SELECT * FROM android_pairing_tokens WHERE token_hash = $1 AND workspace_id = $2`,
      [hash, workspaceId],
    );
    const row = res.rows[0];
    if (!row) throw new Error('PAIRING_TOKEN_INVALID');
    if (row.usedAt) throw new Error('PAIRING_TOKEN_USED');
    if (new Date(row.expiresAt).getTime() < Date.now()) {
      throw new Error('PAIRING_TOKEN_EXPIRED');
    }
    return row;
  }

  async markPairingTokenUsed(tokenId: string, deviceId: string): Promise<void> {
    await this.pool.query(
      `UPDATE android_pairing_tokens SET used_at = now(), device_id = $2 WHERE id = $1`,
      [tokenId, deviceId],
    );
  }

  // --- Devices ---

  async createDevice(input: CreateDeviceInput): Promise<{ device: AndroidDevice; credential: string }> {
    const { credential, hash, prefix } = generateCredential();
    const id = randomUUID();
    const res = await this.pool.query<AndroidDevice>(
      `INSERT INTO android_devices
        (id, workspace_id, device_name, credential_hash, credential_prefix,
         app_version, android_version, device_model, capability_level, enabled)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, true)
       RETURNING *`,
      [
        id,
        input.workspaceId,
        input.deviceName,
        hash,
        prefix,
        input.appVersion ?? null,
        input.androidVersion ?? null,
        input.deviceModel ?? null,
        input.capabilityLevel,
      ],
    );
    return { device: res.rows[0]!, credential };
  }

  async getDevice(deviceId: string): Promise<AndroidDevice | null> {
    const res = await this.pool.query<AndroidDevice>(
      `SELECT * FROM android_devices WHERE id = $1`,
      [deviceId],
    );
    return res.rows[0] ?? null;
  }

  async verifyDeviceCredential(deviceId: string, credential: string): Promise<AndroidDevice | null> {
    const hash = hashSecret(credential);
    const res = await this.pool.query<AndroidDevice>(
      `SELECT * FROM android_devices WHERE id = $1 AND credential_hash = $2 AND enabled = true AND revoked_at IS NULL`,
      [deviceId, hash],
    );
    return res.rows[0] ?? null;
  }

  async updateDeviceHeartbeat(
    deviceId: string,
    fields: { appVersion?: string; androidVersion?: string; deviceModel?: string; capabilityLevel?: string },
  ): Promise<void> {
    await this.pool.query(
      `UPDATE android_devices
       SET last_seen_at = now(),
           app_version = COALESCE($2, app_version),
           android_version = COALESCE($3, android_version),
           device_model = COALESCE($4, device_model),
           capability_level = COALESCE($5, capability_level),
           updated_at = now()
       WHERE id = $1`,
      [
        deviceId,
        fields.appVersion ?? null,
        fields.androidVersion ?? null,
        fields.deviceModel ?? null,
        fields.capabilityLevel ?? null,
      ],
    );
  }

  async revokeDevice(deviceId: string): Promise<void> {
    await this.pool.query(
      `UPDATE android_devices SET revoked_at = now(), enabled = false, updated_at = now() WHERE id = $1`,
      [deviceId],
    );
  }

  async listDevices(workspaceId: string): Promise<AndroidDevice[]> {
    const res = await this.pool.query<AndroidDevice>(
      `SELECT * FROM android_devices WHERE workspace_id = $1 ORDER BY created_at DESC`,
      [workspaceId],
    );
    return res.rows;
  }

  // --- Notification events ---

  async insertNotificationEvent(
    input: {
      workspaceId: string;
      deviceId: string;
      eventId: string;
      packageName: string;
      notificationKey?: string;
      postTime: Date;
      title?: string;
      text?: string;
      bigText?: string;
      subText?: string;
      summaryText?: string;
      category?: string;
      groupKey?: string;
      channelId?: string;
      isGroupSummary: boolean;
      hasContentIntent: boolean;
      hasDeleteIntent: boolean;
      extrasKeys: string[];
      payloadHash: string;
    },
  ): Promise<{ row: NotificationEventRow; isNew: boolean }> {
    const id = randomUUID();
    try {
      const res = await this.pool.query<NotificationEventRow>(
        `INSERT INTO android_notification_events
          (id, workspace_id, device_id, event_id, package_name, notification_key,
           post_time, title, text, big_text, sub_text, summary_text, category,
           group_key, channel_id, is_group_summary, has_content_intent, has_delete_intent,
           extras_keys, payload_hash, state)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, 'PENDING')
         RETURNING *`,
        [
          id,
          input.workspaceId,
          input.deviceId,
          input.eventId,
          input.packageName,
          input.notificationKey ?? null,
          input.postTime,
          input.title ?? null,
          input.text ?? null,
          input.bigText ?? null,
          input.subText ?? null,
          input.summaryText ?? null,
          input.category ?? null,
          input.groupKey ?? null,
          input.channelId ?? null,
          input.isGroupSummary,
          input.hasContentIntent,
          input.hasDeleteIntent,
          input.extrasKeys,
          input.payloadHash,
        ],
      );
      // Update device counters
      await this.pool.query(
        `UPDATE android_devices
         SET notification_count = notification_count + 1,
             last_event_at = now(),
             last_seen_at = now(),
             updated_at = now()
         WHERE id = $1`,
        [input.deviceId],
      );
      return { row: res.rows[0]!, isNew: true };
    } catch (err) {
      // Unique constraint violation on (device_id, event_id) → duplicate
      if (err instanceof Error && 'code' in err && (err as { code: string }).code === '23505') {
        const existing = await this.pool.query<NotificationEventRow>(
          `SELECT * FROM android_notification_events WHERE device_id = $1 AND event_id = $2`,
          [input.deviceId, input.eventId],
        );
        return { row: existing.rows[0]!, isNew: false };
      }
      throw err;
    }
  }

  async markEventIngested(
    eventId: string,
    sourceEventId: string,
    opportunityId: string,
  ): Promise<void> {
    await this.pool.query(
      `UPDATE android_notification_events
       SET state = 'INGESTED', source_event_id = $2, opportunity_id = $3, updated_at = now()
       WHERE id = $1`,
      [eventId, sourceEventId, opportunityId],
    );
  }

  async markEventRejected(eventId: string, reason: string): Promise<void> {
    await this.pool.query(
      `UPDATE android_notification_events
       SET state = 'REJECTED', error_message = $2, updated_at = now()
       WHERE id = $1`,
      [eventId, reason],
    );
  }

  async markEventFailed(eventId: string, error: string): Promise<void> {
    await this.pool.query(
      `UPDATE android_notification_events
       SET state = 'FAILED', error_message = $2, updated_at = now()
       WHERE id = $1`,
      [eventId, error],
    );
  }

  async getPendingEvents(deviceId: string, limit = 50): Promise<NotificationEventRow[]> {
    const res = await this.pool.query<NotificationEventRow>(
      `SELECT * FROM android_notification_events
       WHERE device_id = $1 AND state = 'PENDING'
       ORDER BY post_time ASC
       LIMIT $2`,
      [deviceId, limit],
    );
    return res.rows;
  }

  // --- Nonce replay cache (uses a temporary table approach) ---

  async checkAndStoreNonce(_deviceId: string, _nonce: string, _ttlSeconds: number): Promise<boolean> {
    // Simple approach: use a session-level temp table or pg_advisory_xact_lock
    // For MVP, we use a lightweight approach with an in-memory set in the connector.
    // The DB-level check is a fallback using a transactional advisory lock + check.
    // Returns true if nonce is new (not replayed), false if replayed.
    // This is a stub — the actual replay protection is in-memory in the bridge service.
    return true;
  }
}
