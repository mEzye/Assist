// Pictures of widgets: files of their own, never in the database.
import type { FastifyInstance } from 'fastify';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { fail } from './messages.js';

export type MediaStore = {
  /** Returns the id of the new file. */
  save(userId: string, data: Buffer): Promise<string>;
  /** Null when this user has no such file. */
  read(userId: string, id: string): Promise<Buffer | null>;
  remove(userId: string, id: string): Promise<void>;
};

// Ids come from URLs and item values: nothing but a UUID may reach a path.
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function diskStore(root: string): MediaStore {
  const path = (userId: string, id: string) => (uuid.test(id) ? join(root, userId, id) : null);
  return {
    async save(userId, data) {
      const id = randomUUID();
      await mkdir(join(root, userId), { recursive: true });
      await writeFile(join(root, userId, id), data, { flag: 'wx' });
      return id;
    },
    async read(userId, id) {
      const file = path(userId, id);
      if (!file) return null;
      try {
        return await readFile(file);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw error;
      }
    },
    async remove(userId, id) {
      const file = path(userId, id);
      if (file) await rm(file, { force: true });
    },
  };
}

export const mediaRoot = resolve(process.env.ASSIST_MEDIA_DIR || join(process.env.ASSIST_DATA_DIR || '.data', 'media'));
export const media = diskStore(mediaRoot);

/** The type by the first bytes; the header of a request proves nothing. */
export function imageType(data: Buffer) {
  const starts = (text: string, at = 0) => data.subarray(at, at + text.length).toString('latin1') === text;
  if (starts('\x89PNG\r\n\x1a\n')) return 'image/png';
  if (starts('\xff\xd8\xff')) return 'image/jpeg';
  if (starts('GIF87a') || starts('GIF89a')) return 'image/gif';
  if (starts('RIFF') && starts('WEBP', 8)) return 'image/webp';
  return null;
}

type RequireUser = (req: any, reply: any) => Promise<{ id: string } | null>;

/** A plugin of its own, so that the raw body parser stays inside these routes. */
export function mediaRoutes(requireUser: RequireUser) {
  return async (app: FastifyInstance) => {
    app.removeAllContentTypeParsers();
    app.addContentTypeParser('*', { parseAs: 'buffer' }, (_req, body, done) => done(null, body));
    app.setErrorHandler((error: { statusCode?: number }, req, reply) => {
      if (error.statusCode === 413) return reply.code(413).send(fail(req, 'fileTooLarge'));
      throw error;
    });
    app.post('/api/media', { bodyLimit: 8 * 1024 * 1024 }, async (req, reply) => {
      const user = await requireUser(req, reply);
      if (!user) return;
      if (!Buffer.isBuffer(req.body) || !imageType(req.body))
        return reply.code(400).send(fail(req, 'unsupportedImage'));
      return { id: await media.save(user.id, req.body) };
    });
    app.get<{ Params: { id: string } }>('/api/media/:id', async (req, reply) => {
      const user = await requireUser(req, reply);
      if (!user) return;
      const data = await media.read(user.id, req.params.id);
      const type = data && imageType(data);
      if (!type) return reply.code(404).send(fail(req, 'recordNotFound'));
      return reply
        .header('Content-Type', type)
        .header('X-Content-Type-Options', 'nosniff')
        .header('Cache-Control', 'private, max-age=31536000, immutable')
        .send(data);
    });
  };
}
