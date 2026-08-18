import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import type { BridgeService } from './bridge-service.js';
import type { AndroidBridgeConfig } from '@job-radar/config';
import {
  pairingRequestSchema,
  notificationEventSchema,
  notificationEventBatchSchema,
  heartbeatSchema,
} from './bridge-schemas.js';
import { BridgeError } from './bridge-errors.js';

export interface BridgeRouteContext {
  service: BridgeService;
  config: AndroidBridgeConfig;
}

function isBridgeEnabled(ctx: BridgeRouteContext, reply: FastifyReply): boolean {
  if (!ctx.config.enabled) {
    reply.code(503).send({ error: 'BRIDGE_DISABLED', message: 'Android bridge is not enabled' });
    return false;
  }
  return true;
}

function sendBridgeError(reply: FastifyReply, err: unknown): void {
  if (err instanceof BridgeError) {
    reply.code(err.statusCode).send({ error: err.code, message: err.message });
    return;
  }
  // Map known pairing errors
  if (err instanceof Error) {
    if (err.message === 'PAIRING_TOKEN_INVALID') {
      reply.code(401).send({ error: 'PAIRING_TOKEN_INVALID', message: 'Invalid pairing code' });
      return;
    }
    if (err.message === 'PAIRING_TOKEN_EXPIRED') {
      reply.code(401).send({ error: 'PAIRING_TOKEN_EXPIRED', message: 'Pairing code expired' });
      return;
    }
    if (err.message === 'PAIRING_TOKEN_USED') {
      reply.code(401).send({ error: 'PAIRING_TOKEN_USED', message: 'Pairing code already used' });
      return;
    }
  }
  reply.code(500).send({ error: 'INTERNAL_ERROR', message: 'Internal server error' });
}

/**
 * Extract and validate device auth headers from the request.
 */
function extractDeviceAuth(req: FastifyRequest): {
  deviceId: string;
  credential: string;
  timestamp: string;
  nonce: string;
} | null {
  const h = req.headers;
  const deviceId = h['x-device-id'];
  const credential = h['x-device-credential'];
  const timestamp = h['x-timestamp'];
  const nonce = h['x-nonce'];
  if (typeof deviceId !== 'string' || typeof credential !== 'string' ||
      typeof timestamp !== 'string' || typeof nonce !== 'string') {
    return null;
  }
  return { deviceId, credential, timestamp, nonce };
}

function requireDeviceAuth(req: FastifyRequest, reply: FastifyReply): {
  deviceId: string;
  credential: string;
  timestamp: string;
  nonce: string;
} | null {
  const auth = extractDeviceAuth(req);
  if (!auth) {
    reply.code(401).send({ error: 'CREDENTIAL_INVALID', message: 'Missing device auth headers' });
    return null;
  }
  return auth;
}

export function registerBridgeRoutes(app: FastifyInstance, ctx: BridgeRouteContext): void {
  // --- Pairing: POST /api/android/pair ---
  app.post('/api/android/pair', async (req: FastifyRequest, reply: FastifyReply) => {
    if (!isBridgeEnabled(ctx, reply)) return;
    try {
      const parsed = pairingRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        reply.code(400).send({ error: 'VALIDATION_ERROR', message: parsed.error.message });
        return;
      }
      const result = await ctx.service.pair(parsed.data);
      reply.code(200).send(result);
    } catch (err) {
      sendBridgeError(reply, err);
    }
  });

  // --- Events: POST /api/android/events ---
  app.post('/api/android/events', async (req: FastifyRequest, reply: FastifyReply) => {
    if (!isBridgeEnabled(ctx, reply)) return;
    const auth = requireDeviceAuth(req, reply);
    if (!auth) return;
    try {
      const device = await ctx.service.authenticateDevice(
        auth.deviceId,
        auth.credential,
        auth.timestamp,
        auth.nonce,
      );
      ctx.service.checkRateLimit(device.id);
      const parsed = notificationEventSchema.safeParse(req.body);
      if (!parsed.success) {
        reply.code(400).send({ error: 'VALIDATION_ERROR', message: parsed.error.message });
        return;
      }
      const result = await ctx.service.ingestNotificationEvent(device, parsed.data);
      reply.code(200).send(result);
    } catch (err) {
      sendBridgeError(reply, err);
    }
  });

  // --- Events batch: POST /api/android/events/batch ---
  app.post('/api/android/events/batch', async (req: FastifyRequest, reply: FastifyReply) => {
    if (!isBridgeEnabled(ctx, reply)) return;
    const auth = requireDeviceAuth(req, reply);
    if (!auth) return;
    try {
      const device = await ctx.service.authenticateDevice(
        auth.deviceId,
        auth.credential,
        auth.timestamp,
        auth.nonce,
      );
      ctx.service.checkRateLimit(device.id);
      const parsed = notificationEventBatchSchema.safeParse(req.body);
      if (!parsed.success) {
        reply.code(400).send({ error: 'VALIDATION_ERROR', message: parsed.error.message });
        return;
      }
      const result = await ctx.service.ingestNotificationBatch(device, parsed.data.events);
      reply.code(200).send(result);
    } catch (err) {
      sendBridgeError(reply, err);
    }
  });

  // --- Heartbeat: POST /api/android/heartbeat ---
  app.post('/api/android/heartbeat', async (req: FastifyRequest, reply: FastifyReply) => {
    if (!isBridgeEnabled(ctx, reply)) return;
    const auth = requireDeviceAuth(req, reply);
    if (!auth) return;
    try {
      const device = await ctx.service.authenticateDevice(
        auth.deviceId,
        auth.credential,
        auth.timestamp,
        auth.nonce,
      );
      const parsed = heartbeatSchema.safeParse(req.body);
      if (!parsed.success) {
        reply.code(400).send({ error: 'VALIDATION_ERROR', message: parsed.error.message });
        return;
      }
      const result = await ctx.service.heartbeat(device, parsed.data);
      reply.code(200).send(result);
    } catch (err) {
      sendBridgeError(reply, err);
    }
  });

  // --- Admin: GET /api/android/devices (requires internal auth token) ---
  app.get('/api/android/devices', async (req: FastifyRequest, reply: FastifyReply) => {
    if (!isBridgeEnabled(ctx, reply)) return;
    const authHeader = req.headers['authorization'];
    if (typeof authHeader !== 'string' || authHeader !== `Bearer ${ctx.config.authToken}`) {
      reply.code(401).send({ error: 'CREDENTIAL_INVALID', message: 'Admin auth required' });
      return;
    }
    try {
      const devices = await ctx.service.listDevices();
      // Never expose credential hashes
      const safe = devices.map((d) => ({
        id: d.id,
        deviceName: d.deviceName,
        credentialPrefix: d.credentialPrefix,
        appVersion: d.appVersion,
        androidVersion: d.androidVersion,
        deviceModel: d.deviceModel,
        capabilityLevel: d.capabilityLevel,
        enabled: d.enabled,
        lastSeenAt: d.lastSeenAt,
        lastEventAt: d.lastEventAt,
        notificationCount: d.notificationCount,
        revokedAt: d.revokedAt,
        createdAt: d.createdAt,
      }));
      reply.code(200).send({ devices: safe });
    } catch (err) {
      sendBridgeError(reply, err);
    }
  });

  // --- Admin: POST /api/android/pairing-token (generate new pairing code) ---
  app.post('/api/android/pairing-token', async (req: FastifyRequest, reply: FastifyReply) => {
    if (!isBridgeEnabled(ctx, reply)) return;
    const authHeader = req.headers['authorization'];
    if (typeof authHeader !== 'string' || authHeader !== `Bearer ${ctx.config.authToken}`) {
      reply.code(401).send({ error: 'CREDENTIAL_INVALID', message: 'Admin auth required' });
      return;
    }
    try {
      const result = await ctx.service.createPairingToken();
      reply.code(200).send(result);
    } catch (err) {
      sendBridgeError(reply, err);
    }
  });

  // --- Admin: POST /api/android/devices/:id/revoke ---
  app.post('/api/android/devices/:id/revoke', async (req: FastifyRequest, reply: FastifyReply) => {
    if (!isBridgeEnabled(ctx, reply)) return;
    const authHeader = req.headers['authorization'];
    if (typeof authHeader !== 'string' || authHeader !== `Bearer ${ctx.config.authToken}`) {
      reply.code(401).send({ error: 'CREDENTIAL_INVALID', message: 'Admin auth required' });
      return;
    }
    try {
      const { id } = req.params as { id: string };
      await ctx.service.revokeDevice(id);
      reply.code(200).send({ ok: true });
    } catch (err) {
      sendBridgeError(reply, err);
    }
  });
}
