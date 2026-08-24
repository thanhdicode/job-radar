import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { hashPassword, verifyPassword } from './dashboard-api.js';

describe('scrypt password hashing', () => {
  it('round-trips a password through salted scrypt', async () => {
    const stored = await hashPassword('S3cret!pass');
    expect(stored.startsWith('scrypt$')).toBe(true);
    await expect(verifyPassword('S3cret!pass', stored)).resolves.toBe(true);
  });

  it('produces a unique salt per hash', async () => {
    const a = await hashPassword('same-password');
    const b = await hashPassword('same-password');
    expect(a).not.toBe(b);
    await expect(verifyPassword('same-password', a)).resolves.toBe(true);
    await expect(verifyPassword('same-password', b)).resolves.toBe(true);
  });

  it('rejects a wrong password', async () => {
    const stored = await hashPassword('correct-horse');
    await expect(verifyPassword('wrong-battery', stored)).resolves.toBe(false);
  });

  it('rejects malformed stored hashes without throwing', async () => {
    await expect(verifyPassword('x', 'scrypt$!!!$###')).resolves.toBe(false);
    await expect(verifyPassword('x', '')).resolves.toBe(false);
  });

  it('still verifies legacy unsalted sha-256 hex (migration window)', async () => {
    const legacy = createHash('sha256').update('old-pass').digest('hex');
    await expect(verifyPassword('old-pass', legacy)).resolves.toBe(true);
    await expect(verifyPassword('other-pass', legacy)).resolves.toBe(false);
  });
});
