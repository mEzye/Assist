// Custom templates, widgets placed on boards and their items. The shapes are in `shared/widgets.ts`.
// Records: `templates`, `widgets`, and `items:<widget id>`, so that reading one widget never decrypts another.
import type { FastifyInstance } from 'fastify';
import {
  filesOf, isSingleWidget, readItemData, readTemplate, standardTemplate,
  type PlacedWidget, type WidgetItem, type WidgetTemplate,
} from '../shared/widgets.js';
import { validWeatherSettings } from '../shared/place.js';
import { db, get, id, list, open, put, remove } from './store.js';
import { media } from './media.js';
import { fail } from './messages.js';

const itemLimit = 1000;
const kindOfItems = (widgetId: string) => 'items:' + widgetId;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const bodyOf = (req: { body?: unknown }) => (isRecord(req.body) ? req.body : {});

export const widgetsOf = (userId: string) => list(userId, 'widgets') as Promise<PlacedWidget[]>;
export const templatesOf = (userId: string) => list(userId, 'templates') as Promise<WidgetTemplate[]>;

async function templateOf(userId: string, templateId: unknown): Promise<WidgetTemplate | null> {
  if (typeof templateId !== 'string') return null;
  return standardTemplate(templateId) ?? await get(userId, 'templates', templateId);
}

const validWidget = ({ title, settings }: { title: unknown; settings: unknown }) =>
  typeof title === 'string' && title.length <= 100 &&
  isRecord(settings) && Buffer.byteLength(JSON.stringify(settings)) <= 4096;

async function removeFiles(userId: string, files: string[]) {
  for (const file of new Set(files)) await media.remove(userId, file);
}

async function deleteWidget(userId: string, widgetId: string) {
  const items: WidgetItem[] = await list(userId, kindOfItems(widgetId));
  for (const item of items) await remove(userId, kindOfItems(widgetId), item.id);
  await remove(userId, 'widgets', widgetId);
  await removeFiles(userId, items.flatMap((item) => filesOf(item.data)));
}

/** How many entries of a widget are read for the preview of its board: enough for the order to hold. */
const previewReads = 200;
const previewEntries = 12;
const coverCount = 4;
const textCap = 120;

/**
 * For the preview of the boards: of each widget with entries, the first small pictures and the length of the text of
 * the first entries, never the text.
 */
async function previewsOf(userId: string) {
  const covers: Record<string, string[]> = {};
  const entries: Record<string, number[]> = {};
  for (const widget of await widgetsOf(userId)) {
    const template = await templateOf(userId, widget.template);
    if (!template || template.view.type === 'builtin') continue;
    const fields = Object.entries(template.fields);
    const image = fields.find(([, type]) => type === 'image')?.[0];
    const text = template.view.type === 'code'
      ? undefined : template.view.show.find((key) => template.fields[key] === 'text');
    const rows = await db.query(
      'SELECT data FROM records WHERE user_id=$1 AND kind=$2 LIMIT $3',
      [userId, kindOfItems(widget.id), previewReads],
    );
    const items = rows.rows.map((row: any) => open<WidgetItem>(row.data))
      .sort((a: WidgetItem, b: WidgetItem) => a.order - b.order);
    if (!items.length) continue;
    entries[widget.id] = items.slice(0, previewEntries).map((item: WidgetItem) => {
      const value = text && item.data[text];
      return typeof value === 'string' ? Math.min(value.length, textCap) : 0;
    });
    const files = items.flatMap((item: WidgetItem) => {
      const value = image && item.data[image];
      return typeof value === 'object' && value ? [value.small] : [];
    });
    if (files.length) covers[widget.id] = files.slice(0, coverCount);
  }
  return { covers, entries };
}

export async function dropBoardWidgets(userId: string, boardId: string) {
  for (const widget of await widgetsOf(userId))
    if (widget.boardId === boardId) await deleteWidget(userId, widget.id);
}

/** Deletes the files an item stopped using, unless another item of the widget shows them too. */
async function dropUnused(userId: string, files: string[], others: WidgetItem[]) {
  const used = new Set(others.flatMap((item) => filesOf(item.data)));
  await removeFiles(userId, files.filter((file) => !used.has(file)));
}

/** True when every file the values name is one of this user's. `known` were checked before. */
async function ownFiles(userId: string, data: WidgetItem['data'], known: string[] = []) {
  for (const file of filesOf(data))
    if (!known.includes(file) && !(await media.read(userId, file))) return false;
  return true;
}

type RequireUser = (req: any, reply: any) => Promise<{ id: string } | null>;

export function registerWidgets(app: FastifyInstance, requireUser: RequireUser) {
  /** A route of the signed-in user. */
  const route = (
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    url: string,
    handler: (userId: string, req: any, reply: any) => Promise<unknown>,
  ) => app.route({
    method,
    url,
    handler: async (req, reply) => {
      const user = await requireUser(req, reply);
      return user ? handler(user.id, req, reply) : reply;
    },
  });
  const notFound = (req: any, reply: any) => reply.code(404).send(fail(req, 'recordNotFound'));
  const invalid = (req: any, reply: any) => reply.code(400).send(fail(req, 'invalidData'));

  route('GET', '/api/board-covers', previewsOf);

  route('POST', '/api/templates', async (userId, req, reply) => {
    const read = readTemplate(req.body);
    if ('wrong' in read) return reply.code(400).send(fail(req, 'invalidTemplate', { part: read.wrong }));
    return put(userId, 'templates', { id: id(), version: 1, ...read.template });
  });
  route('PATCH', '/api/templates/:id', async (userId, req, reply) => {
    const old = await get(userId, 'templates', req.params.id);
    if (!old) return notFound(req, reply);
    const read = readTemplate(req.body);
    if ('wrong' in read) return reply.code(400).send(fail(req, 'invalidTemplate', { part: read.wrong }));
    return put(userId, 'templates', { id: old.id, version: old.version + 1, ...read.template });
  });
  route('DELETE', '/api/templates/:id', async (userId, req, reply) => {
    const old = await get(userId, 'templates', req.params.id);
    if (!old) return notFound(req, reply);
    if ((await widgetsOf(userId)).some((widget) => widget.template === old.id))
      return reply.code(409).send(fail(req, 'templateInUse'));
    await remove(userId, 'templates', old.id);
    return {};
  });

  route('POST', '/api/widgets', async (userId, req, reply) => {
    const { boardId, template, title = '', settings = {} } = bodyOf(req);
    if (typeof boardId !== 'string' || !(await get(userId, 'boards', boardId)))
      return reply.code(404).send(fail(req, 'boardNotFound'));
    if (isSingleWidget(template)) return invalid(req, reply);
    if (!(await templateOf(userId, template))) return reply.code(404).send(fail(req, 'templateNotFound'));
    if (!validWidget({ title, settings })) return invalid(req, reply);
    return put(userId, 'widgets', { id: id(), boardId, template, title, settings });
  });
  route('PATCH', '/api/widgets/:id', async (userId, req, reply) => {
    const old = await get(userId, 'widgets', req.params.id);
    if (!old) return notFound(req, reply);
    const body = bodyOf(req);
    const next = { ...old };
    for (const key of ['title', 'settings', 'boardId'] as const)
      if (Object.hasOwn(body, key)) Object.assign(next, { [key]: body[key] });
    if (!validWidget(next)) return invalid(req, reply);
    if (old.template === 'weather' && Object.hasOwn(body, 'settings') && !validWeatherSettings(next.settings))
      return invalid(req, reply);
    if (typeof next.boardId !== 'string' || !(await get(userId, 'boards', next.boardId)))
      return reply.code(404).send(fail(req, 'boardNotFound'));
    return put(userId, 'widgets', next);
  });
  route('DELETE', '/api/widgets/:id', async (userId, req, reply) => {
    const old = await get(userId, 'widgets', req.params.id);
    if (!old) return notFound(req, reply);
    await deleteWidget(userId, old.id);
    return {};
  });

  route('GET', '/api/widgets/:id/items', async (userId, req, reply) => {
    if (!(await get(userId, 'widgets', req.params.id))) return notFound(req, reply);
    const items: WidgetItem[] = await list(userId, kindOfItems(req.params.id));
    return { items: items.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)) };
  });
  route('POST', '/api/widgets/:id/items', async (userId, req, reply) => {
    const widget = await get(userId, 'widgets', req.params.id);
    const template = widget && await templateOf(userId, widget.template);
    if (!template) return notFound(req, reply);
    const { data: input, order } = bodyOf(req);
    const data = readItemData(template, input);
    if (!data || (order !== undefined && !Number.isFinite(order))) return invalid(req, reply);
    if (!Object.keys(data).length) return reply.code(400).send(fail(req, 'emptyItem'));
    const items: WidgetItem[] = await list(userId, kindOfItems(widget.id));
    if (items.length >= itemLimit) return reply.code(409).send(fail(req, 'tooManyItems', { max: itemLimit }));
    if (!(await ownFiles(userId, data))) return invalid(req, reply);
    return put(userId, kindOfItems(widget.id), {
      id: id(),
      order: order ?? items.reduce((end, item) => Math.max(end, item.order + 1), 0),
      data,
    });
  });
  route('PATCH', '/api/widgets/:id/items/:item', async (userId, req, reply) => {
    const widget = await get(userId, 'widgets', req.params.id);
    const template = widget && await templateOf(userId, widget.template);
    const old: WidgetItem | null = template && await get(userId, kindOfItems(widget.id), req.params.item);
    if (!template || !old) return notFound(req, reply);
    const { data: input, order = old.order } = bodyOf(req);
    if (!Number.isFinite(order) || (input !== undefined && !isRecord(input))) return invalid(req, reply);
    // A change of the order alone leaves the values as they are.
    const changed = readItemData(template, input ?? {});
    if (!changed) return invalid(req, reply);
    // Values the template no longer names stay as they are: its fields may have changed since.
    const data = { ...old.data, ...changed };
    for (const key of Object.keys(input ?? {}))
      if (Object.hasOwn(template.fields, key) && !Object.hasOwn(changed, key)) delete data[key];
    if (!Object.keys(data).length) return reply.code(400).send(fail(req, 'emptyItem'));
    if (!(await ownFiles(userId, data, filesOf(old.data)))) return invalid(req, reply);
    const next = { id: old.id, order: order as number, data };
    await put(userId, kindOfItems(widget.id), next);
    const kept = new Set(filesOf(data));
    const dropped = filesOf(old.data).filter((file) => !kept.has(file));
    if (dropped.length) await dropUnused(userId, dropped, await list(userId, kindOfItems(widget.id)));
    return next;
  });
  route('DELETE', '/api/widgets/:id/items/:item', async (userId, req, reply) => {
    const widget = await get(userId, 'widgets', req.params.id);
    const old: WidgetItem | null = widget && await get(userId, kindOfItems(widget.id), req.params.item);
    if (!old) return notFound(req, reply);
    await remove(userId, kindOfItems(widget.id), old.id);
    await dropUnused(userId, filesOf(old.data), await list(userId, kindOfItems(widget.id)));
    return {};
  });
}
