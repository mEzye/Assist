// Web Push keys: from the environment, or made once and kept with the local data. New keys would cut off every
// browser that already subscribed, so they must outlive a restart.
import { generateVAPIDKeys } from 'web-push';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { localData } from './store.js';

export type PushKeys = { publicKey: string; privateKey: string };
export const pushKeysFile = 'push-keys.json';

export function localKeys(folder: string): PushKeys {
  const path = resolve(folder, pushKeysFile);
  try {
    writeFileSync(path, JSON.stringify(generateVAPIDKeys()), { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
  return JSON.parse(readFileSync(path, 'utf8'));
}

const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey } = process.env;
/** Missing only on a hosted server without keys: reminders are off there. */
export const pushKeys: PushKeys | undefined =
  publicKey && privateKey ? { publicKey, privateKey } : localData ? localKeys(localData) : undefined;
