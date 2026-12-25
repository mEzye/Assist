// Ids and stored secrets are kept as their SHA-256.
import { createHash } from 'node:crypto';

export const hash = (s: string) => createHash('sha256').update(s).digest('hex');
