import { describe, it, expect, beforeEach, vi } from 'vitest';
import { BridgeService } from './bridge-service.js';
import { BridgeError } from './bridge-errors.js';
import type { AndroidBridgeRepository, AndroidDevice, NotificationEventRow } from './bridge-repository.js';
import type { AndroidBridgeConfig } from '@job-radar/config';
import type { Logger } from '@job-radar/observability';
import type { ProcessDeps } from '@job-radar/core';
import { InMemoryProcessRepo } from '../connectors/shared/in-memory-process-repo.js';
import { FakeNotifier } from '../telegram/fake-notifier.js';
import { ExactDedupEngine, SystemClock } from '@job-radar/core';
import { createMetricsRegistry, createHotPathMetrics, createLogger } from '@job-radar/observability';

function makeConfig(overrides: Partial<AndroidBridgeConfig> = {}): AndroidBridgeConfig {
  return {
    enabled: true,
    authToken: 'test-auth-token-1234567890',
    requestTimeoutMs: 10000,
    maxBodyKb: 32,
    rateLimitPerMin: 60,
    pairingTtlSeconds: 300,
    timestampSkewSeconds: 120,
    facebookPackages: ['com.facebook.katana', 'com.facebook.lite'],
    ...overrides,
  };
}

function makeDevice(overrides: Partial<AndroidDevice> = {}): AndroidDevice {
  return {
    id: '00000000-0000-0000-0000-000000000001',
    workspaceId: '00000000-0000-0000-0000-000000000001',
    deviceName: 'Test Device',
    credentialHash: 'hash',
    credentialPrefix: 'jrd_dev_…',
    appVersion: '1.0.0',
    androidVersion: '14',
    deviceModel: 'Pixel 8',
    capabilityLevel: 'FB_ALERT_ONLY',
    enabled: true,
    lastSeenAt: null,
    lastEventAt: null,
    notificationCount: 0,
    revokedAt: null,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function makeEventRow(overrides: Partial<NotificationEventRow> = {}): NotificationEventRow {
  return {
    id: '00000000-0000-0000-0000-000000000002',
    workspaceId: '00000000-0000-0000-0000-000000000001',
    deviceId: '00000000-0000-0000-0000-000000000001',
    eventId: 'evt-001',
    packageName: 'com.facebook.katana',
    notificationKey: 'key-001',
    postTime: '2026-01-01T00:00:00Z',
    receivedAt: '2026-01-01T00:00:01Z',
    title: 'Freelance VN',
    text: 'Can dev lam landing page',
    bigText: null,
    subText: null,
    summaryText: null,
    category: null,
    groupKey: null,
    channelId: null,
    isGroupSummary: false,
    hasContentIntent: true,
    hasDeleteIntent: false,
    extrasKeys: [],
    payloadHash: 'hash-001',
    state: 'PENDING',
    sourceEventId: null,
    opportunityId: null,
    errorMessage: null,
    createdAt: '2026-01-01T00:00:01Z',
    updatedAt: '2026-01-01T00:00:01Z',
    ...overrides,
  };
}

function makeMockRepo(): AndroidBridgeRepository {
  return {
    createPairingToken: vi.fn().mockResolvedValue({
      token: { id: 'tok-1', workspaceId: 'ws-1', tokenHash: 'h', displayCode: 'ABCD1234', deviceId: null, usedAt: null, expiresAt: new Date(Date.now() + 300000).toISOString(), createdAt: new Date().toISOString() },
      code: 'jrp_testcode',
      displayCode: 'ABCD1234',
    }),
    consumePairingToken: vi.fn(),
    markPairingTokenUsed: vi.fn().mockResolvedValue(undefined),
    createDevice: vi.fn().mockResolvedValue({
      device: makeDevice(),
      credential: 'jrd_testcredential',
    }),
    getDevice: vi.fn(),
    verifyDeviceCredential: vi.fn(),
    updateDeviceHeartbeat: vi.fn().mockResolvedValue(undefined),
    revokeDevice: vi.fn().mockResolvedValue(undefined),
    listDevices: vi.fn().mockResolvedValue([]),
    insertNotificationEvent: vi.fn(),
    markEventIngested: vi.fn().mockResolvedValue(undefined),
    markEventRejected: vi.fn().mockResolvedValue(undefined),
    markEventFailed: vi.fn().mockResolvedValue(undefined),
    getPendingEvents: vi.fn().mockResolvedValue([]),
    checkAndStoreNonce: vi.fn().mockResolvedValue(true),
  } as unknown as AndroidBridgeRepository;
}

function makeProcessDeps(): ProcessDeps {
  const metricsRegistry = createMetricsRegistry();
  const metrics = createHotPathMetrics(metricsRegistry);
  return {
    repo: new InMemoryProcessRepo(),
    dedup: new ExactDedupEngine(),
    notifier: new FakeNotifier(),
    clock: new SystemClock(),
    metrics,
    workspaceId: '00000000-0000-0000-0000-000000000001',
    alertMaxAgeSeconds: 900,
  };
}

describe('BridgeService', () => {
  let repo: AndroidBridgeRepository;
  let service: BridgeService;
  let logger: Logger;
  let processDeps: ProcessDeps;

  beforeEach(() => {
    repo = makeMockRepo();
    logger = createLogger({ level: 'silent', isProduction: false });
    processDeps = makeProcessDeps();
    service = new BridgeService({
      repo,
      logger,
      config: makeConfig(),
      workspaceId: '00000000-0000-0000-0000-000000000001',
      processDeps,
    });
  });

  describe('createPairingToken', () => {
    it('creates a pairing token with display code', async () => {
      const result = await service.createPairingToken();
      expect(result.code).toBe('jrp_testcode');
      expect(result.displayCode).toBe('ABCD1234');
      expect(result.expiresAt).toBeDefined();
    });
  });

  describe('pair', () => {
    it('pairs a device with valid code', async () => {
      (repo.consumePairingToken as ReturnType<typeof vi.fn>).mockResolvedValue({
        id: 'tok-1',
        workspaceId: 'ws-1',
      });
      const result = await service.pair({
        pairingCode: 'jrp_testcode',
        deviceName: 'Pixel 8',
        capabilityLevel: 'FB_ALERT_ONLY',
      });
      expect(result.deviceId).toBeDefined();
      expect(result.credential).toBe('jrd_testcredential');
      expect(repo.markPairingTokenUsed).toHaveBeenCalled();
    });

    it('throws on invalid pairing code', async () => {
      (repo.consumePairingToken as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('PAIRING_TOKEN_INVALID'),
      );
      await expect(
        service.pair({ pairingCode: 'invalid', deviceName: 'Pixel 8', capabilityLevel: 'FB_DISABLED' }),
      ).rejects.toThrow('PAIRING_TOKEN_INVALID');
    });

    it('throws on expired pairing code', async () => {
      (repo.consumePairingToken as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('PAIRING_TOKEN_EXPIRED'),
      );
      await expect(
        service.pair({ pairingCode: 'expired', deviceName: 'Pixel 8', capabilityLevel: 'FB_DISABLED' }),
      ).rejects.toThrow('PAIRING_TOKEN_EXPIRED');
    });
  });

  describe('authenticateDevice', () => {
    it('authenticates valid device with valid credential and timestamp', async () => {
      const device = makeDevice();
      (repo.verifyDeviceCredential as ReturnType<typeof vi.fn>).mockResolvedValue(device);
      const result = await service.authenticateDevice(
        device.id,
        'jrd_credential',
        String(Date.now()),
        'nonce-1',
      );
      expect(result.id).toBe(device.id);
    });

    it('rejects timestamp outside skew window', async () => {
      await expect(
        service.authenticateDevice(
          '00000000-0000-0000-0000-000000000001',
          'jrd_credential',
          String(Date.now() - 300000), // 5 minutes ago, skew is 120s
          'nonce-1',
        ),
      ).rejects.toMatchObject({ code: 'TIMESTAMP_SKEW' });
    });

    it('rejects nonce replay', async () => {
      const device = makeDevice();
      (repo.verifyDeviceCredential as ReturnType<typeof vi.fn>).mockResolvedValue(device);
      const ts = String(Date.now());
      await service.authenticateDevice(device.id, 'jrd_credential', ts, 'nonce-replay');
      await expect(
        service.authenticateDevice(device.id, 'jrd_credential', ts, 'nonce-replay'),
      ).rejects.toMatchObject({ code: 'NONCE_REPLAY' });
    });

    it('rejects invalid credential', async () => {
      (repo.verifyDeviceCredential as ReturnType<typeof vi.fn>).mockResolvedValue(null);
      await expect(
        service.authenticateDevice(
          '00000000-0000-0000-0000-000000000001',
          'wrong',
          String(Date.now()),
          'nonce-2',
        ),
      ).rejects.toMatchObject({ code: 'CREDENTIAL_INVALID' });
    });
  });

  describe('ingestNotificationEvent', () => {
    it('rejects disallowed package', async () => {
      const device = makeDevice();
      await expect(
        service.ingestNotificationEvent(device, {
          eventId: 'evt-1',
          packageName: 'com.example.other',
          postTime: Date.now(),
          isGroupSummary: false,
          hasContentIntent: false,
          hasDeleteIntent: false,
          extrasKeys: [],
          payloadHash: 'hash',
          nonce: 'n1',
          occurredAt: Date.now(),
        }),
      ).rejects.toMatchObject({ code: 'PACKAGE_NOT_ALLOWED' });
    });

    it('ingests a valid Facebook notification event', async () => {
      const device = makeDevice();
      const row = makeEventRow();
      (repo.insertNotificationEvent as ReturnType<typeof vi.fn>).mockResolvedValue({
        row,
        isNew: true,
      });
      const result = await service.ingestNotificationEvent(device, {
        eventId: 'evt-001',
        packageName: 'com.facebook.katana',
        postTime: Date.now(),
        title: 'Freelance VN',
        text: 'Can dev lam landing page gap',
        isGroupSummary: false,
        hasContentIntent: true,
        hasDeleteIntent: false,
        extrasKeys: [],
        payloadHash: 'hash-001',
        nonce: 'n1',
        occurredAt: Date.now(),
      });
      expect(result.isNew).toBe(true);
      expect(repo.markEventIngested).toHaveBeenCalled();
    });

    it('returns duplicate for already-seen event', async () => {
      const device = makeDevice();
      const row = makeEventRow({ state: 'INGESTED' });
      (repo.insertNotificationEvent as ReturnType<typeof vi.fn>).mockResolvedValue({
        row,
        isNew: false,
      });
      const result = await service.ingestNotificationEvent(device, {
        eventId: 'evt-001',
        packageName: 'com.facebook.katana',
        postTime: Date.now(),
        isGroupSummary: false,
        hasContentIntent: false,
        hasDeleteIntent: false,
        extrasKeys: [],
        payloadHash: 'hash-001',
        nonce: 'n1',
        occurredAt: Date.now(),
      });
      expect(result.isNew).toBe(false);
      expect(result.state).toBe('INGESTED');
    });

    it('rejects event with no text content', async () => {
      const device = makeDevice();
      const row = makeEventRow({ title: null, text: null, bigText: null });
      (repo.insertNotificationEvent as ReturnType<typeof vi.fn>).mockResolvedValue({
        row,
        isNew: true,
      });
      await service.ingestNotificationEvent(device, {
        eventId: 'evt-empty',
        packageName: 'com.facebook.katana',
        postTime: Date.now(),
        isGroupSummary: false,
        hasContentIntent: false,
        hasDeleteIntent: false,
        extrasKeys: [],
        payloadHash: 'hash-empty',
        nonce: 'n2',
        occurredAt: Date.now(),
      });
      expect(repo.markEventRejected).toHaveBeenCalled();
    });
  });

  describe('heartbeat', () => {
    it('updates device heartbeat', async () => {
      const device = makeDevice();
      const result = await service.heartbeat(device, {
        appVersion: '1.1.0',
        pendingEventCount: 3,
      });
      expect(result.ok).toBe(true);
      expect(repo.updateDeviceHeartbeat).toHaveBeenCalled();
    });
  });

  describe('checkRateLimit', () => {
    it('allows requests under the limit', async () => {
      const device = makeDevice();
      expect(() => service.checkRateLimit(device.id)).not.toThrow();
    });

    it('rejects requests over the limit', async () => {
      const limitedService = new BridgeService({
        repo,
        logger,
        config: makeConfig({ rateLimitPerMin: 2 }),
        workspaceId: '00000000-0000-0000-0000-000000000001',
        processDeps,
      });
      const device = makeDevice();
      limitedService.checkRateLimit(device.id);
      limitedService.checkRateLimit(device.id);
      expect(() => limitedService.checkRateLimit(device.id)).toThrow(BridgeError);
      try {
        limitedService.checkRateLimit(device.id);
      } catch (e) {
        expect((e as BridgeError).code).toBe('RATE_LIMITED');
      }
    });
  });
});
