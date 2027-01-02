// The one template every widget is made from, and the data a widget keeps. Pure: used by the server and the web.
//
//   template      what a widget is: its fields and how they are drawn. Standard ones live here, custom ones in the database.
//   placed widget one block on a board: which template, a title of its own, settings.
//   item          one entry inside a placed widget, such as one book. Stored on its own, so a change writes only it.
//
// Pictures are never in a record: an image value only names files of the media store.

export type FieldType = 'text' | 'image' | 'link' | 'number' | 'check';

/** Who draws the widget. */
export type WidgetView =
  /** A React component of Assist, see `web/widgets/registry.tsx`. Only for standard widgets. */
  | { type: 'builtin' }
  /** Ready parts: cards or rows that show the named fields, in this order. */
  | { type: 'grid' | 'list'; show: string[]; ratio?: 'portrait' | 'square' | 'landscape' }
  /** Own code: a file of the media store, to run in an isolated frame. Reserved, not accepted yet. */
  | { type: 'code'; file: string };

/** What a widget may read besides its own items. Only code will need it. */
export type WidgetAccess = 'tasks:read' | 'notes:read';

export type WidgetTemplate = {
  id: string;
  version: number;
  name: string;
  fields: Record<string, FieldType>;
  /** Names of the fields for people; without one the key is shown. */
  labels?: Record<string, string>;
  view: WidgetView;
  access: WidgetAccess[];
};

export type PlacedWidget = {
  id: string;
  boardId: string;
  /** The id of a standard or a custom template. */
  template: string;
  /** Empty means the name of the template. */
  title: string;
  settings: Record<string, unknown>;
};

/** Ids of two files of the media store: a small copy for the board and a large one to open. */
export type ImageValue = { small: string; large: string; width: number; height: number };
export type FieldValue = string | number | boolean | ImageValue | null;
export type WidgetItem = { id: string; order: number; data: Record<string, FieldValue> };

/** One of each per board: their place in the layout is their own id, and they have no `PlacedWidget` record. */
export const singleWidgets = ['timeline', 'notes'] as const;
export type SingleWidget = (typeof singleWidgets)[number];

/** The names of standard widgets are translated by id in the web app. */
export const standardTemplates: WidgetTemplate[] = [
  { id: 'timeline', version: 1, name: 'Day timeline', fields: {}, view: { type: 'builtin' }, access: ['tasks:read'] },
  { id: 'notes', version: 1, name: 'Notes', fields: {}, view: { type: 'builtin' }, access: ['notes:read'] },
  {
    id: 'pictures', version: 1, name: 'Pictures',
    fields: { photo: 'image', caption: 'text' },
    view: { type: 'grid', show: ['photo', 'caption'], ratio: 'portrait' },
    access: [],
  },
  { id: 'ideas', version: 1, name: 'Ideas', fields: { text: 'text' }, view: { type: 'grid', show: ['text'] }, access: [] },
  { id: 'today', version: 1, name: 'Today', fields: {}, view: { type: 'builtin' }, access: ['tasks:read'] },
  { id: 'dayNotes', version: 1, name: 'Notes of the day', fields: {}, view: { type: 'builtin' }, access: ['tasks:read', 'notes:read'] },
  { id: 'weather', version: 1, name: 'Weather', fields: {}, view: { type: 'builtin' }, access: [] },
];

export const isSingleWidget = (id: unknown): id is SingleWidget => singleWidgets.some((item) => item === id);
export const standardTemplate = (id: string) => standardTemplates.find((item) => item.id === id);

const fieldTypes: FieldType[] = ['text', 'image', 'link', 'number', 'check'];
const ratios = ['portrait', 'square', 'landscape'];
const fieldKey = /^[a-z][a-zA-Z0-9]{0,31}$/;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Reads a custom template a person or an agent wrote. `wrong` names the part that is not valid. */
export function readTemplate(input: unknown): { template: Omit<WidgetTemplate, 'id' | 'version'> } | { wrong: string } {
  if (!isRecord(input)) return { wrong: 'template' };
  const { name, fields, labels, view } = input;
  if (typeof name !== 'string' || !name.trim() || name.length > 100) return { wrong: 'name' };
  if (!isRecord(fields)) return { wrong: 'fields' };
  const keys = Object.keys(fields);
  if (!keys.length || keys.length > 20) return { wrong: 'fields' };
  for (const key of keys)
    if (!fieldKey.test(key) || !fieldTypes.includes(fields[key] as FieldType)) return { wrong: 'fields.' + key };
  if (labels !== undefined && (!isRecord(labels) || Object.entries(labels).some(([key, label]) =>
    !keys.includes(key) || typeof label !== 'string' || label.length > 100))) return { wrong: 'labels' };
  if (!isRecord(view) || (view.type !== 'grid' && view.type !== 'list')) return { wrong: 'view.type' };
  const { show, ratio } = view;
  if (!Array.isArray(show) || !show.length || new Set(show).size !== show.length || !show.every((key) => keys.includes(key)))
    return { wrong: 'view.show' };
  if (ratio !== undefined && !ratios.includes(ratio as string)) return { wrong: 'view.ratio' };
  // Ready parts only ever show the widget's own items.
  if (input.access !== undefined && !(Array.isArray(input.access) && !input.access.length)) return { wrong: 'access' };
  return {
    template: {
      name: name.trim(),
      fields: fields as Record<string, FieldType>,
      ...(labels ? { labels: labels as Record<string, string> } : {}),
      view: { type: view.type, show, ...(ratio ? { ratio: ratio as 'portrait' } : {}) },
      access: [],
    },
  };
}

export function isWebLink(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 2000) return false;
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

const isFileId = (value: unknown) => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value);
const isSide = (value: unknown) => Number.isInteger(value) && (value as number) > 0 && (value as number) <= 20000;

function readValue(type: FieldType, value: unknown): FieldValue | undefined {
  if (value === null || value === '') return null;
  if (type === 'text') return typeof value === 'string' && value.length <= 5000 ? value : undefined;
  if (type === 'link') return isWebLink(value) ? value : undefined;
  if (type === 'number') return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
  if (type === 'check') return typeof value === 'boolean' ? value : undefined;
  if (!isRecord(value)) return undefined;
  const { small, large, width, height } = value;
  if (!isFileId(small) || !isFileId(large) || !isSide(width) || !isSide(height)) return undefined;
  return { small, large, width, height } as ImageValue;
}

/** The values of an item its template knows. Null when one of them does not fit its field. */
export function readItemData(template: WidgetTemplate, input: unknown): WidgetItem['data'] | null {
  if (!isRecord(input)) return null;
  const data: WidgetItem['data'] = {};
  for (const [key, type] of Object.entries(template.fields)) {
    if (!Object.hasOwn(input, key)) continue;
    const value = readValue(type, input[key]);
    if (value === undefined) return null;
    if (value !== null) data[key] = value;
  }
  return data;
}

/** The media files an item uses. */
export const filesOf = (data: WidgetItem['data']): string[] =>
  Object.values(data).flatMap((value) => typeof value === 'object' && value ? [value.small, value.large] : []);
