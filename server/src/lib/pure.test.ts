import { describe, expect, it } from 'vitest';
import { avatarUrl } from './avatar';
import { badRequest, forbidden, notFound, unauthorized } from './errors';

describe('avatarUrl', () => {
  it('returns attachment URL when ID exists', () => {
    expect(avatarUrl('avatar-1')).toBe('/api/attachments/avatar-1');
  });

  it('returns null without attachment ID', () => {
    expect(avatarUrl(null)).toBeNull();
    expect(avatarUrl(undefined)).toBeNull();
  });
});

describe('HTTP error helpers', () => {
  it('builds errors with status and code', () => {
    expect(badRequest('Invalid input', 'INVALID')).toMatchObject({ status: 400, code: 'INVALID', message: 'Invalid input' });
    expect(unauthorized()).toMatchObject({ status: 401, code: 'UNAUTHORIZED' });
    expect(forbidden()).toMatchObject({ status: 403, code: 'FORBIDDEN' });
    expect(notFound()).toMatchObject({ status: 404, code: 'NOT_FOUND' });
  });
});

describe('HttpError', () => {
  it('preserves Error identity and metadata', () => {
    const error = forbidden('Private resource');
    expect(error).toBeInstanceOf(Error);
    expect(error.status).toBe(403);
    expect(error.code).toBe('FORBIDDEN');
    expect(error.message).toBe('Private resource');
  });
});
