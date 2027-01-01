// `npm run example`: Assist with a filled board, in a data folder of its own. Your `.data` is not touched.
// Delete `.data-example` to start over.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { HOME_BOARD } from '../../shared/homeBoard';

const here = import.meta.dirname;
const origin = 'http://localhost:3100';
const account = { email: 'example@example.com', password: 'example-board' };

Object.assign(process.env, {
  PORT: '3100', HOST: '127.0.0.1', APP_URL: origin, ASSIST_DATA_DIR: resolve(here, '../../.data-example'), ASSIST_BACKUP_DIR: 'off',
});
// Never a real database or real integrations.
for (const key of ['DATABASE_URL', 'ASSIST_MEDIA_DIR', 'NODE_ENV', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'VAPID_PRIVATE_KEY'])
  delete process.env[key];
// Resolves when the server listens.
await import('../../server/index');

let cookie = '';
async function send(path: string, body: BodyInit | undefined, type: string, method = 'POST') {
  const response = await fetch(`${origin}/api${path}`, {
    method, body, headers: { cookie, 'X-Assist-Lang': 'uk', ...(body && { 'Content-Type': type }) },
  });
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
  cookie ||= response.headers.get('set-cookie')?.split(';')[0] ?? '';
  return response.json();
}
const call = (path: string, body?: unknown, method?: string) =>
  send(path, body ? JSON.stringify(body) : undefined, 'application/json', method);
const template = (file: string) => JSON.parse(readFileSync(join(here, file), 'utf8'));

/** The app makes a small and a large copy of a picture; these are small enough to serve as both. */
async function picture(name: string) {
  const file = new Uint8Array(readFileSync(join(here, 'pictures', name + '.webp')));
  const [small, large] = [await send('/media', file, 'image/webp'), await send('/media', file, 'image/webp')];
  return { small: small.id, large: large.id, width: 480, height: 720 };
}

async function widget(boardId: string, templateId: string, title: string, items: Record<string, unknown>[]) {
  const { id } = await call('/widgets', { boardId, template: templateId, title });
  for (const data of items) await call(`/widgets/${id}/items`, { data });
  return id as string;
}

async function fill() {
  const { boards } = await call('/workspace', undefined, 'GET');
  for (const board of boards) if (board.id !== HOME_BOARD) await call(`/boards/${board.id}`, undefined, 'DELETE');

  const { id: board } = await call('/boards', { title: 'Хобі', color: '#8a61e5' });
  const films = await call('/templates', template('films.json'));
  const files = await call('/templates', template('where-files-are.json'));

  const books = await widget(board, 'pictures', 'Книжки', [
    { photo: await picture('misto'), caption: 'Місто' },
    { photo: await picture('dune'), caption: 'Дюна' },
    { photo: await picture('tygrolovy'), caption: 'Тигролови' },
    { photo: await picture('solaris'), caption: 'Соляріс' },
    { photo: await picture('hobbit'), caption: 'Гобіт' },
    { photo: await picture('kobzar'), caption: 'Кобзар' },
  ]);
  const seen = await widget(board, films.id, 'Фільми', [
    { poster: await picture('arrival'), title: 'Прибуття', seen: true, trailer: 'https://www.youtube.com/results?search_query=arrival+trailer' },
    { poster: await picture('tini'), title: 'Тіні забутих предків', seen: true },
    { poster: await picture('runner'), title: 'Той, хто біжить по лезу 2049', seen: false },
    { poster: await picture('spirited'), title: 'Віднесені привидами', seen: false },
  ]);
  const where = await widget(board, files.id, 'Де що лежить', [
    { what: 'Фото з відпустки', computer: 'Ноутбук', path: 'D:\\Фото\\2026' },
    { what: 'Курсова', computer: 'Ноутбук', path: 'D:\\Навчання\\Курсова' },
    { what: 'Старі ігри', computer: 'Домашній ПК', path: 'E:\\Ігри' },
    { what: 'Скани документів', computer: 'Домашній ПК', path: 'C:\\Документи\\Скани' },
  ]);
  const note = { boardId: board, title: 'Ідеї', body: 'Що подивитися далі і що перечитати.' };
  await call('/notes', note);
  await call(`/boards/${board}`, {
    layout: {
      removedWidgets: ['timeline'],
      tiles: {
        axis: 'x', ratio: 0.6,
        first: { axis: 'y', ratio: 0.52, first: books, second: seen },
        second: { axis: 'y', ratio: 0.55, first: where, second: 'notes' },
      },
    },
  }, 'PATCH');
}

const known = await call('/auth/login', account).then(() => true, () => false);
if (!known) {
  await call('/auth/register', account);
  await fill();
}
console.log(`\n${origin}\nemail:    ${account.email}\npassword: ${account.password}\n`);
