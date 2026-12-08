import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { credentials, hashPassword, verifyPassword } from './passwords';

describe('credentials', () => {
  it('normalizes email and password and derives a stable subject', () => {
    const a = credentials({ email: '  User@Example.COM ', password: 'páss' })!;
    const b = credentials({ email: 'user@example.com', password: 'páss' })!;
    expect(a.email).toBe('user@example.com');
    expect(a.password).toBe('páss');
    expect(a.subject).toBe(b.subject);
    expect(credentials({ email: 'café@example.com', password: 'x' })!.email).toBe('café@example.com');
    expect(a.subject).not.toBe(credentials({ email: 'other@example.com', password: 'x' })!.subject);
  });

  it.each([
    ['null body', null],
    ['string body', 'email'],
    ['missing password', { email: 'a@b.co' }],
    ['non-string email', { email: 5, password: 'x' }],
    ['non-string password', { email: 'a@b.co', password: 5 }],
    ['email without domain dot', { email: 'a@b', password: 'x' }],
    ['email with whitespace inside', { email: 'a b@c.de', password: 'x' }],
    ['email with two @', { email: 'a@b@c.de', password: 'x' }],
    ['email with control char', { email: 'a\u0000@c.de', password: 'x' }],
    ['empty password', { email: 'a@b.co', password: '' }],
    ['email over 254 chars', { email: 'a'.repeat(250) + '@b.co', password: 'x' }],
    ['password over 256 units', { email: 'a@b.co', password: 'x'.repeat(257) }],
    ['password over 128 characters', { email: 'a@b.co', password: 'x'.repeat(129) }],
  ])('rejects %s', (_name, body) => {
    expect(credentials(body)).toBeNull();
  });

  it('counts password length in characters, not UTF-16 units', () => {
    expect(credentials({ email: 'a@b.co', password: '😀'.repeat(128) })).not.toBeNull();
    expect(credentials({ email: 'a@b.co', password: '😀'.repeat(129) })).toBeNull();
  });
});

describe('password hashing', { timeout: 20_000 }, () => {
  it('verifies the right password, rejects a wrong one, and salts each hash', async () => {
    const verifier = await hashPassword('correct horse');
    expect(await verifyPassword('correct horse', verifier)).toBe(true);
    expect(await verifyPassword('wrong horse', verifier)).toBe(false);
    expect(await hashPassword('correct horse')).not.toBe(verifier);
  });

  it('rejects malformed or foreign verifiers instead of throwing', async () => {
    const verifier = await hashPassword('pw');
    const [, salt, hash] = verifier.split('$');
    for (const bad of [42, `scrypt-v2$${salt}$${hash}`, `scrypt-v1$${salt}$${hash.slice(2)}`])
      expect(await verifyPassword('pw', bad)).toBe(false);
  });
});

describe('limitPasswordRequest', () => {
  type Limiter = typeof import('./passwords').limitPasswordRequest;
  let limit: Limiter;

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    vi.resetModules(); // the limiter keeps module-level counters
    limit = (await import('./passwords')).limitPasswordRequest;
  });
  afterEach(() => vi.useRealTimers());

  const attempt = (subject: string, ip = '1.1.1.1') => {
    const result = limit(ip, subject);
    if ('release' in result) result.release?.();
    return result;
  };

  it('blocks a subject after 10 attempts for the rest of the 15 minute window, then allows again', () => {
    for (let i = 0; i < 10; i++) expect(attempt('s')).toHaveProperty('release');
    const blocked = attempt('s');
    expect(blocked).toEqual({ retryAfter: 900 });
    vi.advanceTimersByTime(600_000);
    expect(attempt('s')).toEqual({ retryAfter: 300 });
    vi.advanceTimersByTime(300_000);
    expect(attempt('s')).toHaveProperty('release');
  });

  it('does not let one subject lockout affect another subject', () => {
    for (let i = 0; i < 10; i++) attempt('s');
    expect(attempt('other')).toHaveProperty('release');
  });

  it('blocks an IP after 90 attempts across different subjects', () => {
    for (let i = 0; i < 90; i++) expect(attempt(`s${i}`)).toHaveProperty('release');
    expect(attempt('fresh')).toHaveProperty('retryAfter');
    expect(attempt('fresh', '2.2.2.2')).toHaveProperty('release');
  });

  it('allows at most two hashing operations at once until one is released', () => {
    const a = limit('1.1.1.1', 'a');
    limit('1.1.1.1', 'b');
    expect(limit('1.1.1.1', 'c')).toEqual({ retryAfter: 1 });
    (a as { release(): void }).release();
    expect(limit('1.1.1.1', 'c')).toHaveProperty('release');
  });

  it('a successful login is not counted against the IP limit', () => {
    for (let i = 0; i < 89; i++) attempt(`s${i}`);
    const ok = limit('1.1.1.1', 'good') as { release(): void; succeed(): void };
    ok.release();
    ok.succeed();
    expect(attempt('next-1')).toHaveProperty('release');
    expect(attempt('next-2')).toHaveProperty('retryAfter');
  });

  it('a successful login resets the subject counter and refunds the IP counter', () => {
    for (let i = 0; i < 9; i++) attempt('s');
    const last = limit('1.1.1.1', 's') as { release(): void; succeed(): void };
    last.release();
    last.succeed();
    for (let i = 0; i < 10; i++) expect(attempt('s')).toHaveProperty('release');
    expect(attempt('s')).toHaveProperty('retryAfter');
  });
});
