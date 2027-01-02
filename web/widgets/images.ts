// A picture of a file: two WebP copies made once in the browser. The original is not kept.
import type { ImageValue } from '../../shared/widgets';
import { currentLang, translate } from '../i18n';
import { fitWithin } from './layout';

const smallSide = 640;
const largeSide = 2000;

/** The file cannot be read as a picture: trying again would not help. */
export class UnreadableImage extends Error {}

export const mediaUrl = (id: string) => '/api/media/' + id;

export const isPicture = (file: File | Blob) => file.type.startsWith('image/');

let running = 0;
const waiting: (() => void)[] = [];

/** At most two pictures at a time: each one holds the whole original in memory. */
async function inTurn<T>(work: () => Promise<T>) {
  if (running >= 2) await new Promise<void>((resolve) => waiting.push(resolve));
  else running++;
  try {
    return await work();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}

function encode(canvas: HTMLCanvasElement, type: string) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.84));
}

async function copy(bitmap: ImageBitmap, max: number) {
  const size = fitWithin(bitmap.width, bitmap.height, max);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext('2d')!;
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, 0, 0, size.width, size.height);
  let blob = await encode(canvas, 'image/webp');
  // A browser that cannot write WebP answers with a PNG, which can be too large to send.
  if (blob?.type !== 'image/webp') blob = await encode(canvas, 'image/jpeg');
  canvas.width = canvas.height = 0;
  if (!blob) throw new UnreadableImage(translate('items.unreadable'));
  return { blob, ...size };
}

async function send(blob: Blob) {
  let response: Response;
  try {
    response = await fetch('/api/media', {
      method: 'POST',
      headers: { 'Content-Type': blob.type, 'X-Assist-Lang': currentLang() },
      body: blob,
    });
  } catch {
    throw new Error(translate('api.offline'));
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || typeof result?.id !== 'string')
    throw new Error(typeof result?.error === 'string' ? result.error : translate('api.failed'));
  return result.id as string;
}

export function uploadImage(file: Blob): Promise<ImageValue> {
  return inTurn(async () => {
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      throw new UnreadableImage(translate('items.unreadable'));
    }
    try {
      const large = await copy(bitmap, largeSide);
      const small = await copy(bitmap, smallSide);
      return { small: await send(small.blob), large: await send(large.blob), width: large.width, height: large.height };
    } finally {
      bitmap.close();
    }
  });
}
