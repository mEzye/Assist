// Reads a pasted page or a poster for the browser, which may not open other sites itself. Only public addresses are
// opened, nothing about the user goes out and nothing is stored.
import { lookup } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { pipeline } from 'node:stream';
import { createBrotliDecompress, createUnzip } from 'node:zlib';
import type { FastifyInstance } from 'fastify';

const sizeLimit = 1024 * 1024;
const timeLimit = 6000;
const redirectLimit = 5;
const agent = 'Mozilla/5.0 (compatible; Assist/1.0; link preview)';

/** Everything that is not an address of the open internet. IPv4 written as IPv6 is matched by the IPv4 rules. */
const inside = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) inside.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [
  ['::', 96], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['100::', 64], ['2001::', 32], ['2002::', 16],
  ['fc00::', 7], ['fe80::', 10], ['fec0::', 10], ['ff00::', 8],
] as const) inside.addSubnet(net, bits, 'ipv6');

export function isPublicAddress(address: string) {
  const family = isIP(address);
  return !!family && !inside.check(address, family === 6 ? 'ipv6' : 'ipv4');
}

const refused = () => new Error('refused address');

/** The names are checked where the connection is made, so a second answer of a name server cannot slip by. */
const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, found) => {
    if (error) return callback(error, '');
    if (!found.length || !found.every((item) => isPublicAddress(item.address))) return callback(refused(), '');
    if (options.all) callback(null, found);
    else callback(null, found[0].address, found[0].family);
  });
};

/** The address as it may be opened: http or https, without a name and password, and not a private IP. */
export function checkedUrl(input: string) {
  const url = new URL(input);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  // A typed IP is connected to without a lookup.
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || isIP(host) && !isPublicAddress(host))
    throw refused();
  return url;
}

type Answer = { url: URL; type: string; body: Buffer };

/** A page is cut at the limit, anything else over it is refused. */
export async function fetchPublic(input: string): Promise<Answer> {
  const signal = AbortSignal.timeout(timeLimit);
  let url = checkedUrl(input);
  for (let hop = 0; hop <= redirectLimit; hop++) {
    const response = await new Promise<http.IncomingMessage>((resolve, reject) => {
      (url.protocol === 'https:' ? https : http).get(url, {
        agent: false, lookup: publicLookup, signal,
        headers: { 'User-Agent': agent, 'Accept-Language': 'en', 'Accept-Encoding': 'gzip, br' },
      }, resolve).on('error', reject);
    });
    const status = response.statusCode ?? 0;
    if (status >= 300 && status < 400 && response.headers.location) {
      response.destroy();
      url = checkedUrl(new URL(response.headers.location, url).href);
      continue;
    }
    if (status !== 200) {
      response.destroy();
      throw new Error('status ' + status);
    }
    const type = response.headers['content-type'] ?? '';
    const packed = response.headers['content-encoding'];
    const stream = !packed || packed === 'identity' ? response
      : pipeline(response, packed === 'br' ? createBrotliDecompress() : createUnzip(), () => {});
    const parts: Buffer[] = [];
    let size = 0;
    for await (const part of stream) {
      parts.push(part);
      size += part.length;
      if (size <= sizeLimit) continue;
      if (!type.startsWith('text/html')) throw new Error('too large');
      break;
    }
    response.destroy();
    return { url, type, body: Buffer.concat(parts) };
  }
  throw new Error('too many redirects');
}

export type LinkInfo = { title: string; image?: string; year?: string; by?: string; description?: string; trailer?: string };

const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const plain = (text: unknown) => typeof text !== 'string' ? '' : text
  .replace(/&(#x?[\da-f]+|\w+);/gi, (whole, code: string) => code[0] !== '#' ? entities[code] ?? whole
    : String.fromCodePoint(Math.min(0x10ffff, Number('0' + code.slice(1)) || 0)))
  .replace(/\s+/g, ' ').trim().slice(0, 600);

const first = (value: any) => Array.isArray(value) ? value[0] : value;
const video = /(?:youtube(?:-nocookie)?\.com\/(?:embed\/|watch\?v=)|youtu\.be\/)([\w-]{11})/;

/** What a page says about itself: its JSON-LD first, then the og tags. */
export function readPage(html: string, url: URL): LinkInfo | null {
  // The list of found videos: the trailer is the first one that is not in Russian.
  if (/(^|\.)youtube\.com$/.test(url.hostname) && url.pathname === '/results') {
    for (const [, trailer, title] of html.matchAll(/"videoRenderer":\{"videoId":"([\w-]{11})".*?"title":\{"runs":\[\{"text":"(.*?)"\}/g))
      if (!/russian/i.test(title) && (!/[а-я]/i.test(title) || /[іїєґ]/i.test(title))) return { title: '', trailer };
    return null;
  }
  const meta = (name: string) => {
    const tag = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*>`, 'i'))?.[0];
    return plain(tag?.match(/content=(["'])([\s\S]*?)\1/i)?.[2]);
  };
  let thing: any = {};
  for (const [, block] of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(block.replace(/\/\*[\s\S]*?\*\//g, ''));
      const found = [data, data?.['@graph']].flat(2).find((item) => /Movie|Book|TVSeries|VideoObject/.test(String(item?.['@type'])));
      if (found) { thing = found; break; }
    } catch {
      // A broken block says nothing.
    }
  }
  const named = plain(thing.name) || meta('og:title') || plain(html.match(/<title[^>]*>([^<]*)/i)?.[1]);
  // Goodreads writes the series after the name: "Dune (Dune, #1)".
  const title = named.replace(/ \([^)]*#\d+\)$/, '');
  if (!title) return null;
  const picture = first(thing.image);
  const image = (typeof picture === 'string' ? picture : picture?.url) || meta('og:image');
  const released = String(thing.datePublished ?? thing.dateCreated ?? first(thing.releasedEvent)?.startDate ?? '');
  const year = released.match(/\d{4}/)?.[0] ?? meta('og:title').match(/\((\d{4})\)/)?.[1];
  const by = plain(first(thing.director ?? thing.author)?.name);
  return {
    title,
    image: image ? new URL(image, url).href : undefined,
    year,
    by: by || undefined,
    description: plain(thing.description) || meta('og:description') || undefined,
    trailer: (url.href.match(video) ?? html.match(video))?.[1],
  };
}

const pictures = /^image\/(jpeg|png|webp|gif|avif)\b/;

export function registerLink(app: FastifyInstance, requireUser: (req: any, reply: any) => Promise<unknown>) {
  app.get('/api/link', async (req: any, reply) => {
    if (!(await requireUser(req, reply))) return reply;
    try {
      const { url, type, body } = await fetchPublic(String(req.query.url ?? ''));
      if (pictures.test(type))
        return reply.type(type).header('X-Content-Type-Options', 'nosniff').send(body);
      const info = type.startsWith('text/html') ? readPage(body.toString('utf8'), url) : null;
      return info ?? reply.code(422).send({});
    } catch {
      return reply.code(502).send({});
    }
  });
}
