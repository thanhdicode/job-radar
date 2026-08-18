import { z } from 'zod';

/**
 * Zod schemas for the Android companion bridge API.
 * All device-supplied data is untrusted and validated at this boundary.
 */

// --- Pairing ---

export const pairingRequestSchema = z.object({
  pairingCode: z.string().min(1).max(256),
  deviceName: z.string().min(1).max(128),
  appVersion: z.string().max(64).optional(),
  androidVersion: z.string().max(64).optional(),
  deviceModel: z.string().max(128).optional(),
  capabilityLevel: z
    .enum(['FB_DISABLED', 'FB_ALERT_ONLY', 'FB_OPEN_NOTIFICATION', 'FB_FULL_LINK'])
    .default('FB_DISABLED'),
});

export type PairingRequest = z.infer<typeof pairingRequestSchema>;

export const pairingResponseSchema = z.object({
  deviceId: z.string().uuid(),
  credential: z.string().min(1),
  credentialPrefix: z.string(),
  issuedAt: z.string(),
});

export type PairingResponse = z.infer<typeof pairingResponseSchema>;

// --- Notification event ---

export const notificationEventSchema = z.object({
  eventId: z.string().min(1).max(256),
  packageName: z.string().min(1).max(256),
  notificationKey: z.string().max(512).optional(),
  postTime: z.number().int().positive(),
  title: z.string().max(1024).optional(),
  text: z.string().max(8192).optional(),
  bigText: z.string().max(8192).optional(),
  subText: z.string().max(1024).optional(),
  summaryText: z.string().max(1024).optional(),
  category: z.string().max(128).optional(),
  groupKey: z.string().max(512).optional(),
  channelId: z.string().max(256).optional(),
  isGroupSummary: z.boolean().default(false),
  hasContentIntent: z.boolean().default(false),
  hasDeleteIntent: z.boolean().default(false),
  extrasKeys: z.array(z.string().max(128)).max(64).default([]),
  payloadHash: z.string().min(1).max(128),
  nonce: z.string().min(1).max(128),
  occurredAt: z.number().int().positive(),
});

export type NotificationEventInput = z.infer<typeof notificationEventSchema>;

export const notificationEventBatchSchema = z.object({
  events: z.array(notificationEventSchema).max(100),
});

export type NotificationEventBatch = z.infer<typeof notificationEventBatchSchema>;

// --- Heartbeat ---

export const heartbeatSchema = z.object({
  appVersion: z.string().max(64).optional(),
  androidVersion: z.string().max(64).optional(),
  deviceModel: z.string().max(128).optional(),
  capabilityLevel: z
    .enum(['FB_DISABLED', 'FB_ALERT_ONLY', 'FB_OPEN_NOTIFICATION', 'FB_FULL_LINK'])
    .optional(),
  pendingEventCount: z.number().int().min(0).max(10000).default(0),
});

export type HeartbeatInput = z.infer<typeof heartbeatSchema>;

// --- Auth headers ---

export const deviceAuthHeaderSchema = z.object({
  'x-device-id': z.string().uuid(),
  'x-device-credential': z.string().min(1).max(256),
  'x-timestamp': z.string().min(1),
  'x-nonce': z.string().min(1).max(128),
});

export type DeviceAuthHeaders = z.infer<typeof deviceAuthHeaderSchema>;
