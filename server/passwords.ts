import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const saltSize = 16;
const hashSize = 64;
const dummySalt = randomBytes(saltSize);
const dummyHash = randomBytes(hashSize);
const parameters = { N: 2 ** 16, r: 8, p: 2, maxmem: 96 * 1024 * 1024 };

export function credentials(body: unknown) {
  if (!body || typeof body !== 'object') return null;
  const { email, password } = body as Record<string, unknown>;
  if (typeof email !== 'string' || typeof password !== 'string' || password.length > 256) return null;
  const normalized = email.trim().normalize('NFC').toLowerCase();
  const secret = password.normalize('NFC');
  if (normalized.length > 254 || !/^[^@\s\p{Cc}]+@[^@\s\p{Cc}]+\.[^@\s\p{Cc}]+$/u.test(normalized) ||
      !secret.length || [...secret].length > 128) return null;
  return {
    email: normalized,
    password: secret,
    subject: 'password:' + createHash('sha256').update(normalized).digest('hex'),
  };
}

function derive(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, hashSize, parameters, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(saltSize);
  const derived = await derive(password, salt);
  return `scrypt-v1$${salt.toString('base64url')}$${derived.toString('base64url')}`;
}

export async function verifyPassword(password: string, verifier: unknown) {
  const [version, rawSalt, rawHash] = typeof verifier === 'string' ? verifier.split('$') : [];
  const salt = Buffer.from(rawSalt || '', 'base64url');
  const hash = Buffer.from(rawHash || '', 'base64url');
  const valid = version === 'scrypt-v1' && salt.length === saltSize && hash.length === hashSize;
  const derived = await derive(password, valid ? salt : dummySalt);
  return timingSafeEqual(derived, valid ? hash : dummyHash) && valid;
}

const windowMs = 15 * 60 * 1000;
const attempts = new Map<string, { count: number; expires: number }>();
let sweepAt = 0;
let active = 0;

export function limitPasswordRequest(ip: string, subject: string) {
  if (active >= 2) return { retryAfter: 1 } as const;
  const now = Date.now();
  if (now >= sweepAt) {
    for (const [key, value] of attempts) if (value.expires <= now) attempts.delete(key);
    sweepAt = now + 60000;
  }
  if (attempts.size >= 4096) return { retryAfter: 60 } as const;
  const keys = [[`ip:${ip}`, 90], [subject, 10]] as const;
  for (const [key, limit] of keys) {
    const entry = attempts.get(key);
    if (entry && entry.expires > now && entry.count >= limit)
      return { retryAfter: Math.ceil((entry.expires - now) / 1000) } as const;
  }
  const counted: { key: string; entry: { count: number; expires: number } }[] = [];
  for (const [key] of keys) {
    let entry = attempts.get(key);
    if (entry && entry.expires > now) entry.count += 1;
    else attempts.set(key, entry = { count: 1, expires: now + windowMs });
    counted.push({ key, entry });
  }
  active += 1;
  return {
    release: () => { active -= 1; },
    // A successful attempt resets the subject's counter and is rolled back from the IP counter.
    succeed: () => {
      const [ip, subject] = counted;
      if (attempts.get(ip.key) === ip.entry && --ip.entry.count <= 0) attempts.delete(ip.key);
      if (attempts.get(subject.key) === subject.entry) attempts.delete(subject.key);
    },
  } as const;
}
