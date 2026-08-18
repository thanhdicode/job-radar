import { describe, it, expect } from 'vitest';
import {
  pairingRequestSchema,
  notificationEventSchema,
  heartbeatSchema,
  notificationEventBatchSchema,
} from './bridge-schemas.js';

describe('bridge-schemas', () => {
  describe('pairingRequestSchema', () => {
    it('parses a valid pairing request', () => {
      const result = pairingRequestSchema.safeParse({
        pairingCode: 'jrp_abc123',
        deviceName: 'Pixel 8',
        appVersion: '1.0.0',
        capabilityLevel: 'FB_ALERT_ONLY',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.deviceName).toBe('Pixel 8');
        expect(result.data.capabilityLevel).toBe('FB_ALERT_ONLY');
      }
    });

    it('defaults capabilityLevel to FB_DISABLED', () => {
      const result = pairingRequestSchema.safeParse({
        pairingCode: 'jrp_abc123',
        deviceName: 'Pixel 8',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.capabilityLevel).toBe('FB_DISABLED');
      }
    });

    it('rejects empty pairing code', () => {
      const result = pairingRequestSchema.safeParse({
        pairingCode: '',
        deviceName: 'Pixel 8',
      });
      expect(result.success).toBe(false);
    });

    it('rejects empty device name', () => {
      const result = pairingRequestSchema.safeParse({
        pairingCode: 'jrp_abc123',
        deviceName: '',
      });
      expect(result.success).toBe(false);
    });

    it('rejects invalid capability level', () => {
      const result = pairingRequestSchema.safeParse({
        pairingCode: 'jrp_abc123',
        deviceName: 'Pixel 8',
        capabilityLevel: 'INVALID',
      });
      expect(result.success).toBe(false);
    });
  });

  describe('notificationEventSchema', () => {
    const validEvent = {
      eventId: 'evt-001',
      packageName: 'com.facebook.katana',
      postTime: Date.now(),
      payloadHash: 'abc123',
      nonce: 'nonce-001',
      occurredAt: Date.now(),
    };

    it('parses a valid notification event', () => {
      const result = notificationEventSchema.safeParse(validEvent);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.eventId).toBe('evt-001');
        expect(result.data.isGroupSummary).toBe(false);
        expect(result.data.hasContentIntent).toBe(false);
        expect(result.data.extrasKeys).toEqual([]);
      }
    });

    it('parses event with all optional fields', () => {
      const result = notificationEventSchema.safeParse({
        ...validEvent,
        notificationKey: 'key-123',
        title: 'New post in Freelance VN',
        text: 'Can dev lam landing page',
        bigText: 'Can dev lam landing page gap trong 2 ngay',
        subText: 'sub',
        summaryText: '3 new posts',
        category: 'social',
        groupKey: 'group-fb',
        channelId: 'channel-1',
        isGroupSummary: true,
        hasContentIntent: true,
        hasDeleteIntent: true,
        extrasKeys: ['key1', 'key2'],
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.title).toBe('New post in Freelance VN');
        expect(result.data.isGroupSummary).toBe(true);
        expect(result.data.extrasKeys).toEqual(['key1', 'key2']);
      }
    });

    it('rejects empty package name', () => {
      const result = notificationEventSchema.safeParse({
        ...validEvent,
        packageName: '',
      });
      expect(result.success).toBe(false);
    });

    it('rejects missing nonce', () => {
      const result = notificationEventSchema.safeParse({
        ...validEvent,
        nonce: undefined,
      });
      expect(result.success).toBe(false);
    });

    it('rejects non-positive postTime', () => {
      const result = notificationEventSchema.safeParse({
        ...validEvent,
        postTime: -1,
      });
      expect(result.success).toBe(false);
    });

    it('rejects too many extras keys', () => {
      const result = notificationEventSchema.safeParse({
        ...validEvent,
        extrasKeys: Array(65).fill('key'),
      });
      expect(result.success).toBe(false);
    });
  });

  describe('notificationEventBatchSchema', () => {
    it('parses a valid batch', () => {
      const result = notificationEventBatchSchema.safeParse({
        events: [
          {
            eventId: 'evt-001',
            packageName: 'com.facebook.katana',
            postTime: Date.now(),
            payloadHash: 'abc123',
            nonce: 'nonce-001',
            occurredAt: Date.now(),
          },
        ],
      });
      expect(result.success).toBe(true);
    });

    it('rejects batch over 100 events', () => {
      const events = Array(101).fill(0).map((_, i) => ({
        eventId: `evt-${i}`,
        packageName: 'com.facebook.katana',
        postTime: Date.now(),
        payloadHash: `hash-${i}`,
        nonce: `nonce-${i}`,
        occurredAt: Date.now(),
      }));
      const result = notificationEventBatchSchema.safeParse({ events });
      expect(result.success).toBe(false);
    });
  });

  describe('heartbeatSchema', () => {
    it('parses a valid heartbeat', () => {
      const result = heartbeatSchema.safeParse({
        appVersion: '1.0.0',
        pendingEventCount: 5,
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.pendingEventCount).toBe(5);
      }
    });

    it('defaults pendingEventCount to 0', () => {
      const result = heartbeatSchema.safeParse({});
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.pendingEventCount).toBe(0);
      }
    });

    it('rejects negative pendingEventCount', () => {
      const result = heartbeatSchema.safeParse({ pendingEventCount: -1 });
      expect(result.success).toBe(false);
    });
  });
});
