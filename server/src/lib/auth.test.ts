import { describe, expect, it } from 'vitest';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  AVATAR_COLORS,
  hashPassword,
  hashToken,
  newRefreshToken,
  signAccessToken,
  verifyAccessToken,
  verifyPassword,
} from './auth';

describe('auth helpers', () => {
  it('signs and verifies access tokens', async () => {
    const token = await signAccessToken('user-1');
    expect(await verifyAccessToken(token)).toBe('user-1');
    expect(await verifyAccessToken('invalid-token')).toBeNull();
  });

  it('hashes and verifies passwords', async () => {
    const hash = await hashPassword('correct-password');
    expect(hash).not.toBe('correct-password');
    expect(await verifyPassword(hash, 'correct-password')).toBe(true);
    expect(await verifyPassword(hash, 'wrong-password')).toBe(false);
  });

  it('creates refresh tokens and deterministic token hashes', () => {
    const token = newRefreshToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(token).not.toBe(newRefreshToken());
    expect(hashToken('token')).toBe(hashToken('token'));
    expect(hashToken('token')).not.toBe(hashToken('other'));
  });

  it('exposes auth constants', () => {
    expect(ACCESS_TOKEN_TTL_SECONDS).toBe(600);
    expect(AVATAR_COLORS.length).toBeGreaterThan(0);
  });
});
