import type { Logger } from '@job-radar/observability';
import type { AndroidBridgeRepository, AndroidDevice, NotificationEventRow } from './bridge-repository.js';
import type { AndroidBridgeConfig } from '@job-radar/config';
import { bridgeError } from './bridge-errors.js';
import type { NotificationEventInput, PairingRequest, HeartbeatInput } from './bridge-schemas.js';
import type { RawOpportunityEvent } from '@job-radar/contracts';
import type { ProcessDeps } from '@job-radar/core';
import { processOpportunity } from '@job-radar/core';

/**
 * In-memory nonce replay protection with TTL.
 * Bounded per-device to prevent unbounded growth.
 */
class NonceCache {
  private readonly nonces = new Map<string, number>(); // nonce -> expiry timestamp
  private readonly maxPerDevice = 1000;
  private readonly ttlMs: number;

  constructor(ttlSeconds: number) {
    this.ttlMs = ttlSeconds * 1000;
  }

  /** Returns true if nonce is new, false if replayed. */
  checkAndStore(deviceId: string, nonce: string): boolean {
    const key = `${deviceId}:${nonce}`;
    const now = Date.now();
    // Prune expired entries for this device
    if (this.nonces.size > this.maxPerDevice * 2) {
      for (const [k, expiry] of this.nonces) {
        if (expiry < now) this.nonces.delete(k);
      }
    }
    if (this.nonces.has(key)) {
      const expiry = this.nonces.get(key)!;
      if (expiry > now) return false; // replay
    }
    this.nonces.set(key, now + this.ttlMs);
    return true;
  }
}

/**
 * In-memory rate limiter per device.
 */
class RateLimiter {
  private readonly buckets = new Map<string, number[]>();
  constructor(private readonly perMinute: number) {}

  check(deviceId: string): boolean {
    const now = Date.now();
    const windowStart = now - 60_000;
    const arr = this.buckets.get(deviceId) ?? [];
    const recent = arr.filter((t) => t > windowStart);
    if (recent.length >= this.perMinute) {
      this.buckets.set(deviceId, recent);
      return false;
    }
    recent.push(now);
    this.buckets.set(deviceId, recent);
    return true;
  }
}

export interface BridgeServiceDeps {
  repo: AndroidBridgeRepository;
  logger: Logger;
  config: AndroidBridgeConfig;
  workspaceId: string;
  processDeps: ProcessDeps;
}

const FACEBOOK_ANDROID_SOURCE_ID = '00000000-0000-0000-0000-000000000036';

export class BridgeService {
  private readonly nonceCache: NonceCache;
  private readonly rateLimiter: RateLimiter;

  constructor(private readonly deps: BridgeServiceDeps) {
    this.nonceCache = new NonceCache(deps.config.timestampSkewSeconds * 2);
    this.rateLimiter = new RateLimiter(deps.config.rateLimitPerMin);
  }

  // --- Pairing ---

  async createPairingToken(): Promise<{ code: string; displayCode: string; expiresAt: string }> {
    const { code, displayCode, token } = await this.deps.repo.createPairingToken({
      workspaceId: this.deps.workspaceId,
      ttlSeconds: this.deps.config.pairingTtlSeconds,
    });
    return { code, displayCode, expiresAt: token.expiresAt };
  }

  async pair(req: PairingRequest): Promise<{ deviceId: string; credential: string }> {
    const token = await this.deps.repo.consumePairingToken(this.deps.workspaceId, req.pairingCode);
    const createInput: Parameters<AndroidBridgeRepository['createDevice']>[0] = {
      workspaceId: this.deps.workspaceId,
      deviceName: req.deviceName,
      capabilityLevel: req.capabilityLevel,
    };
    if (req.appVersion !== undefined) createInput.appVersion = req.appVersion;
    if (req.androidVersion !== undefined) createInput.androidVersion = req.androidVersion;
    if (req.deviceModel !== undefined) createInput.deviceModel = req.deviceModel;
    const { device, credential } = await this.deps.repo.createDevice(createInput);
    await this.deps.repo.markPairingTokenUsed(token.id, device.id);
    this.deps.logger.info({ deviceId: device.id, deviceName: req.deviceName }, 'android device paired');
    return { deviceId: device.id, credential };
  }

  // --- Device auth ---

  async authenticateDevice(
    deviceId: string,
    credential: string,
    timestamp: string,
    nonce: string,
  ): Promise<AndroidDevice> {
    // Timestamp skew check
    const ts = Number.parseInt(timestamp, 10);
    if (!Number.isFinite(ts)) {
      throw bridgeError('VALIDATION_ERROR', 'Invalid timestamp', 401);
    }
    const skew = Math.abs(Date.now() - ts);
    if (skew > this.deps.config.timestampSkewSeconds * 1000) {
      throw bridgeError('TIMESTAMP_SKEW', 'Timestamp outside allowed skew window', 401);
    }
    // Nonce replay check
    if (!this.nonceCache.checkAndStore(deviceId, nonce)) {
      throw bridgeError('NONCE_REPLAY', 'Nonce already used', 401);
    }
    // Device credential check
    const device = await this.deps.repo.verifyDeviceCredential(deviceId, credential);
    if (!device) {
      throw bridgeError('CREDENTIAL_INVALID', 'Device credential invalid', 401);
    }
    return device;
  }

  // --- Rate limiting ---

  checkRateLimit(deviceId: string): void {
    if (!this.rateLimiter.check(deviceId)) {
      throw bridgeError('RATE_LIMITED', 'Rate limit exceeded', 429);
    }
  }

  // --- Notification event ingestion ---

  async ingestNotificationEvent(
    device: AndroidDevice,
    input: NotificationEventInput,
  ): Promise<{ eventId: string; state: string; isNew: boolean }> {
    // Package allowlist check
    if (!this.deps.config.facebookPackages.includes(input.packageName)) {
      throw bridgeError(
        'PACKAGE_NOT_ALLOWED',
        `Package ${input.packageName} is not in the allowed list`,
        403,
      );
    }
    // Insert event (idempotent by device_id + event_id)
    const insertInput: Parameters<AndroidBridgeRepository['insertNotificationEvent']>[0] = {
      workspaceId: this.deps.workspaceId,
      deviceId: device.id,
      eventId: input.eventId,
      packageName: input.packageName,
      postTime: new Date(input.postTime),
      isGroupSummary: input.isGroupSummary,
      hasContentIntent: input.hasContentIntent,
      hasDeleteIntent: input.hasDeleteIntent,
      extrasKeys: input.extrasKeys,
      payloadHash: input.payloadHash,
    };
    if (input.notificationKey !== undefined) insertInput.notificationKey = input.notificationKey;
    if (input.title !== undefined) insertInput.title = input.title;
    if (input.text !== undefined) insertInput.text = input.text;
    if (input.bigText !== undefined) insertInput.bigText = input.bigText;
    if (input.subText !== undefined) insertInput.subText = input.subText;
    if (input.summaryText !== undefined) insertInput.summaryText = input.summaryText;
    if (input.category !== undefined) insertInput.category = input.category;
    if (input.groupKey !== undefined) insertInput.groupKey = input.groupKey;
    if (input.channelId !== undefined) insertInput.channelId = input.channelId;
    const { row, isNew } = await this.deps.repo.insertNotificationEvent(insertInput);
    if (!isNew) {
      return { eventId: row.eventId, state: row.state, isNew: false };
    }
    // Process through the pipeline
    await this.processEvent(device, row);
    return { eventId: row.eventId, state: row.state, isNew: true };
  }

  async ingestNotificationBatch(
    device: AndroidDevice,
    events: NotificationEventInput[],
  ): Promise<{ processed: number; duplicates: number; errors: number }> {
    let processed = 0;
    let duplicates = 0;
    let errors = 0;
    for (const input of events) {
      try {
        const result = await this.ingestNotificationEvent(device, input);
        if (result.isNew) processed++;
        else duplicates++;
      } catch (err) {
        errors++;
        this.deps.logger.warn(
          { err: err instanceof Error ? err.message : String(err), eventId: input.eventId },
          'failed to process notification event in batch',
        );
      }
    }
    return { processed, duplicates, errors };
  }

  private async processEvent(device: AndroidDevice, row: NotificationEventRow): Promise<void> {
    try {
      // Build text from available fields
      const textParts: string[] = [];
      if (row.title) textParts.push(row.title);
      if (row.text) textParts.push(row.text);
      if (row.bigText && row.bigText !== row.text) textParts.push(row.bigText);
      const combinedText = textParts.join('\n').trim();

      if (!combinedText) {
        await this.deps.repo.markEventRejected(row.id, 'no text content');
        return;
      }

      // Build RawOpportunityEvent
      const sourceEventId = `facebook_android:${device.id}:${row.eventId}`;
      const rawEvent: RawOpportunityEvent = {
        schemaVersion: 1,
        connectorType: 'facebook_android',
        sourceId: FACEBOOK_ANDROID_SOURCE_ID,
        sourceEventId,
        sourcePublishedAt: new Date(row.postTime).toISOString(),
        connectorReceivedAt: new Date().toISOString(),
        author: {
          platformId: `device:${device.id}`,
          displayName: device.deviceName,
        },
        community: {
          platformId: row.packageName,
          name: row.title ?? 'Facebook Notification',
          kind: 'group',
        },
        content: {
          textOriginal: combinedText,
          ...(row.title ? { title: row.title } : {}),
          openAction: row.hasContentIntent
            ? { kind: 'android_notification', deviceId: device.id, notificationRef: row.eventId }
            : { kind: 'none', reasonCode: 'no_content_intent' },
        },
        platform: {
          rawType: row.packageName,
          queryTags: ['facebook', 'android-bridge'],
          parserVersion: 'facebook-android-v1',
        },
        rawPayload: {
          notificationKey: row.notificationKey,
          packageName: row.packageName,
          category: row.category,
          groupKey: row.groupKey,
          channelId: row.channelId,
          isGroupSummary: row.isGroupSummary,
          hasContentIntent: row.hasContentIntent,
          payloadHash: row.payloadHash,
          deviceId: device.id,
        },
      };

      // Process through the core pipeline
      const result = await processOpportunity(rawEvent, this.deps.processDeps);
      await this.deps.repo.markEventIngested(row.id, sourceEventId, result.opportunityId);
      this.deps.logger.info(
        { eventId: row.eventId, opportunityId: result.opportunityId, outcome: result.outcome },
        'facebook android notification ingested',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await this.deps.repo.markEventFailed(row.id, msg);
      this.deps.logger.error({ err: msg, eventId: row.eventId }, 'failed to process facebook notification');
    }
  }

  // --- Heartbeat ---

  async heartbeat(device: AndroidDevice, input: HeartbeatInput): Promise<{ ok: true }> {
    const updateFields: Parameters<AndroidBridgeRepository['updateDeviceHeartbeat']>[1] = {};
    if (input.appVersion !== undefined) updateFields.appVersion = input.appVersion;
    if (input.androidVersion !== undefined) updateFields.androidVersion = input.androidVersion;
    if (input.deviceModel !== undefined) updateFields.deviceModel = input.deviceModel;
    if (input.capabilityLevel !== undefined) updateFields.capabilityLevel = input.capabilityLevel;
    await this.deps.repo.updateDeviceHeartbeat(device.id, updateFields);
    return { ok: true };
  }

  // --- Device management ---

  async listDevices(): Promise<AndroidDevice[]> {
    return this.deps.repo.listDevices(this.deps.workspaceId);
  }

  async revokeDevice(deviceId: string): Promise<void> {
    await this.deps.repo.revokeDevice(deviceId);
  }
}
