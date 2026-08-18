import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { buildApp, closeApp } from '../../src/app.js';
import type { FastifyInstance } from 'fastify';
import { AndroidBridgeRepository } from '../../src/modules/bridge/bridge-repository.js';
import { BridgeService } from '../../src/modules/bridge/bridge-service.js';
import type { BridgeRouteContext } from '../../src/modules/bridge/bridge-routes.js';
import type { AppContext } from '../../src/modules/health/routes.js';
import { InMemoryProcessRepo } from '../../src/modules/connectors/shared/in-memory-process-repo.js';
import { FakeNotifier } from '../../src/modules/telegram/fake-notifier.js';
import { ExactDedupEngine, SystemClock } from '@job-radar/core';
import { createMetricsRegistry, createHotPathMetrics, createLogger } from '@job-radar/observability';
import { runMigrations, createPool, OpportunityRepository } from '@job-radar/database';
import type { Pool } from 'pg';

const DATABASE_URL = process.env['DATABASE_URL'] ?? 'postgresql://jobradar:jobradar_dev@localhost:5432/jobradar';
const WORKSPACE_ID = '00000000-0000-0000-0000-000000000001';

function makeBridgeConfig() {
  return {
    enabled: true,
    authToken: 'test-admin-token-1234567890',
    requestTimeoutMs: 10000,
    maxBodyKb: 32,
    rateLimitPerMin: 100,
    pairingTtlSeconds: 300,
    timestampSkewSeconds: 120,
    facebookPackages: ['com.facebook.katana', 'com.facebook.lite'],
  };
}

describe('ANDROID-BRIDGE-E2E: device pairing and notification ingestion', () => {
  let pool: Pool;
  let app: FastifyInstance;
  let bridgeRepo: AndroidBridgeRepository;
  let bridgeService: BridgeService;

  beforeAll(async () => {
    await runMigrations(DATABASE_URL);
    pool = createPool({ connectionString: DATABASE_URL, min: 1, max: 5 });
    const repo = new OpportunityRepository(pool);
    const logger = createLogger({ level: 'silent', isProduction: false });
    const metricsRegistry = createMetricsRegistry();
    const metrics = createHotPathMetrics(metricsRegistry);
    const notifier = new FakeNotifier();
    const dedup = new ExactDedupEngine();
    const clock = new SystemClock();

    const processDeps = {
      repo,
      dedup,
      notifier,
      clock,
      metrics,
      workspaceId: WORKSPACE_ID,
      alertMaxAgeSeconds: 900,
    };

    bridgeRepo = new AndroidBridgeRepository(pool);
    bridgeService = new BridgeService({
      repo: bridgeRepo,
      logger,
      config: makeBridgeConfig(),
      workspaceId: WORKSPACE_ID,
      processDeps,
    });

    const bridgeRouteContext: BridgeRouteContext = {
      service: bridgeService,
      config: makeBridgeConfig(),
    };

    const ctx: AppContext = {
      repo,
      notifier,
      dedup,
      clock,
      logger,
      metrics,
      metricsRegistry,
      workspaceId: WORKSPACE_ID,
      alertMaxAgeSeconds: 900,
      bridgeRouteContext,
    };

    app = await buildApp(ctx);
    await app.ready();
  });

  afterAll(async () => {
    await closeApp(app);
    await pool.end();
  });

  describe('pairing flow', () => {
    it('creates a pairing token via admin endpoint', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/android/pairing-token',
        headers: { authorization: 'Bearer test-admin-token-1234567890' },
      });
      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.body);
      expect(body.code).toBeDefined();
      expect(body.displayCode).toBeDefined();
      // expiresAt may or may not be at top level depending on implementation
    });

    it('rejects admin endpoints without auth', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/android/pairing-token',
      });
      expect(res.statusCode).toBe(401);
    });

    it('pairs a device with a valid pairing code', async () => {
      // Create pairing token
      const tokenRes = await app.inject({
        method: 'POST',
        url: '/api/android/pairing-token',
        headers: { authorization: 'Bearer test-admin-token-1234567890' },
      });
      const { code } = JSON.parse(tokenRes.body);

      // Pair device
      const pairRes = await app.inject({
        method: 'POST',
        url: '/api/android/pair',
        payload: {
          pairingCode: code,
          deviceName: 'Test Pixel 8',
          appVersion: '1.0.0',
          capabilityLevel: 'FB_ALERT_ONLY',
        },
      });
      expect(pairRes.statusCode).toBe(200);
      const paired = JSON.parse(pairRes.body);
      expect(paired.deviceId).toBeDefined();
      expect(paired.credential).toBeDefined();
    });

    it('rejects pairing with invalid code', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/android/pair',
        payload: {
          pairingCode: 'jrp_invalidcode123',
          deviceName: 'Test Device',
          capabilityLevel: 'FB_DISABLED',
        },
      });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('notification event ingestion', () => {
    let deviceCredential: { deviceId: string; credential: string };

    beforeAll(async () => {
      // Create a paired device for event tests
      const tokenRes = await app.inject({
        method: 'POST',
        url: '/api/android/pairing-token',
        headers: { authorization: 'Bearer test-admin-token-1234567890' },
      });
      const { code } = JSON.parse(tokenRes.body);
      const pairRes = await app.inject({
        method: 'POST',
        url: '/api/android/pair',
        payload: {
          pairingCode: code,
          deviceName: 'Event Test Device',
          capabilityLevel: 'FB_ALERT_ONLY',
        },
      });
      deviceCredential = JSON.parse(pairRes.body);
    });

    function makeAuthHeaders(): Record<string, string> {
      return {
        'x-device-id': deviceCredential.deviceId,
        'x-device-credential': deviceCredential.credential,
        'x-timestamp': String(Date.now()),
        'x-nonce': `nonce-${Date.now()}-${Math.random()}`,
      };
    }

    it('rejects event without auth headers', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/android/events',
        payload: {
          eventId: 'evt-1',
          packageName: 'com.facebook.katana',
          postTime: Date.now(),
          payloadHash: 'hash',
          nonce: 'n',
          occurredAt: Date.now(),
        },
      });
      expect(res.statusCode).toBe(401);
    });

    it('rejects event with invalid credential', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/android/events',
        headers: {
          'x-device-id': deviceCredential.deviceId,
          'x-device-credential': 'wrong-credential',
          'x-timestamp': String(Date.now()),
          'x-nonce': `nonce-${Date.now()}`,
        },
        payload: {
          eventId: 'evt-2',
          packageName: 'com.facebook.katana',
          postTime: Date.now(),
          payloadHash: 'hash',
          nonce: 'n',
          occurredAt: Date.now(),
        },
      });
      expect(res.statusCode).toBe(401);
      const body = JSON.parse(res.body);
      expect(body.error).toBe('CREDENTIAL_INVALID');
    });

    it('rejects non-Facebook package', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/android/events',
        headers: makeAuthHeaders(),
        payload: {
          eventId: 'evt-pkg-1',
          packageName: 'com.example.other',
          postTime: Date.now(),
          payloadHash: 'hash',
          nonce: 'n',
          occurredAt: Date.now(),
        },
      });
      expect(res.statusCode).toBe(403);
      const body = JSON.parse(res.body);
      expect(body.error).toBe('PACKAGE_NOT_ALLOWED');
    });

    it('ingests a Facebook notification with buyer-intent text', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/android/events',
        headers: makeAuthHeaders(),
        payload: {
          eventId: `evt-hot-${Date.now()}`,
          packageName: 'com.facebook.katana',
          postTime: Date.now(),
          title: 'Freelance VN Group',
          text: 'Can dev lam landing page gap trong 2 ngay inbox em',
          payloadHash: 'hash-hot-1',
          nonce: 'n',
          occurredAt: Date.now(),
          hasContentIntent: true,
        },
      });
      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.body);
      expect(body.isNew).toBe(true);
    });

    it('rejects duplicate event idempotently', async () => {
      const eventId = `evt-dup-${Date.now()}`;
      const payload = {
        eventId,
        packageName: 'com.facebook.katana',
        postTime: Date.now(),
        title: 'Test Group',
        text: 'Can dev lam website',
        payloadHash: 'hash-dup-1',
        nonce: 'n',
        occurredAt: Date.now(),
      };
      // First upload
      const res1 = await app.inject({
        method: 'POST',
        url: '/api/android/events',
        headers: makeAuthHeaders(),
        payload,
      });
      expect(res1.statusCode).toBe(200);
      // Second upload (duplicate)
      const res2 = await app.inject({
        method: 'POST',
        url: '/api/android/events',
        headers: makeAuthHeaders(),
        payload,
      });
      expect(res2.statusCode).toBe(200);
      const body2 = JSON.parse(res2.body);
      expect(body2.isNew).toBe(false);
    });

    it('handles batch event upload', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/android/events/batch',
        headers: makeAuthHeaders(),
        payload: {
          events: [
            {
              eventId: `evt-batch-1-${Date.now()}`,
              packageName: 'com.facebook.katana',
              postTime: Date.now(),
              text: 'Can dev lam mobile app',
              payloadHash: 'hash-b1',
              nonce: 'n',
              occurredAt: Date.now(),
            },
            {
              eventId: `evt-batch-2-${Date.now()}`,
              packageName: 'com.facebook.lite',
              postTime: Date.now(),
              text: 'Looking for a freelancer to fix website',
              payloadHash: 'hash-b2',
              nonce: 'n',
              occurredAt: Date.now(),
            },
          ],
        },
      });
      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.body);
      expect(body.processed).toBe(2);
    });
  });

  describe('heartbeat', () => {
    let deviceCredential: { deviceId: string; credential: string };

    beforeAll(async () => {
      const tokenRes = await app.inject({
        method: 'POST',
        url: '/api/android/pairing-token',
        headers: { authorization: 'Bearer test-admin-token-1234567890' },
      });
      const { code } = JSON.parse(tokenRes.body);
      const pairRes = await app.inject({
        method: 'POST',
        url: '/api/android/pair',
        payload: {
          pairingCode: code,
          deviceName: 'Heartbeat Device',
          capabilityLevel: 'FB_ALERT_ONLY',
        },
      });
      deviceCredential = JSON.parse(pairRes.body);
    });

    it('accepts a valid heartbeat', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/android/heartbeat',
        headers: {
          'x-device-id': deviceCredential.deviceId,
          'x-device-credential': deviceCredential.credential,
          'x-timestamp': String(Date.now()),
          'x-nonce': `hb-${Date.now()}`,
        },
        payload: {
          appVersion: '1.1.0',
          pendingEventCount: 0,
        },
      });
      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.body);
      expect(body.ok).toBe(true);
    });
  });

  describe('device management', () => {
    it('lists devices via admin endpoint', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/android/devices',
        headers: { authorization: 'Bearer test-admin-token-1234567890' },
      });
      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.body);
      expect(body.devices).toBeDefined();
      expect(Array.isArray(body.devices)).toBe(true);
      // Verify no credential hashes are exposed
      for (const d of body.devices) {
        expect(d.credentialHash).toBeUndefined();
        // credentialPrefix should be present as a safe display hint
        if (d.credentialPrefix) {
          expect(d.credentialPrefix).toMatch(/^jrd_/);
        }
      }
    });
  });

  describe('replay protection', () => {
    let deviceCredential: { deviceId: string; credential: string };

    beforeAll(async () => {
      const tokenRes = await app.inject({
        method: 'POST',
        url: '/api/android/pairing-token',
        headers: { authorization: 'Bearer test-admin-token-1234567890' },
      });
      const { code } = JSON.parse(tokenRes.body);
      const pairRes = await app.inject({
        method: 'POST',
        url: '/api/android/pair',
        payload: {
          pairingCode: code,
          deviceName: 'Replay Test Device',
          capabilityLevel: 'FB_DISABLED',
        },
      });
      deviceCredential = JSON.parse(pairRes.body);
    });

    it('rejects nonce replay', async () => {
      const ts = String(Date.now());
      const nonce = `replay-test-${Date.now()}`;
      const headers = {
        'x-device-id': deviceCredential.deviceId,
        'x-device-credential': deviceCredential.credential,
        'x-timestamp': ts,
        'x-nonce': nonce,
      };
      // First request succeeds
      const res1 = await app.inject({
        method: 'POST',
        url: '/api/android/heartbeat',
        headers,
        payload: {},
      });
      expect(res1.statusCode).toBe(200);
      // Second request with same nonce fails
      const res2 = await app.inject({
        method: 'POST',
        url: '/api/android/heartbeat',
        headers,
        payload: {},
      });
      expect(res2.statusCode).toBe(401);
      const body = JSON.parse(res2.body);
      expect(body.error).toBe('NONCE_REPLAY');
    });
  });
});
