// Looking up a film or a book by its name, straight from the browser and without keys, and reading a pasted link
// through our server. Nothing is stored here.
import type { LinkInfo } from '../../server/link';

/** `original` is the English name, by which a trailer is looked for. */
export type Found = Partial<LinkInfo> & { title: string; original?: string; link?: string };

async function json(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}

const through = (url: string) => '/api/link?url=' + encodeURIComponent(url);

/** Without the note in brackets that tells articles apart. */
const bare = (title: string) => title.replace(/ \([^)]*\)$/, '');

export async function findFilms(query: string, signal: AbortSignal): Promise<Found[]> {
  const uk = /[а-яіїєґ]/i.test(query);
  const answer = await json(`https://${uk ? 'uk' : 'en'}.wikipedia.org/w/api.php?` + new URLSearchParams({
    action: 'query', format: 'json', origin: '*', generator: 'search', gsrsearch: query + (uk ? ' фільм' : ' film'),
    gsrlimit: '14', prop: 'pageimages|description|extracts|langlinks', lllang: 'en', lllimit: '14', exintro: '1', explaintext: '1', exsentences: '3',
    exlimit: '14', piprop: 'thumbnail', pithumbsize: '500', pilicense: 'any',
  }), signal);
  return Object.values<any>(answer.query?.pages ?? {}).sort((a, b) => a.index - b.index).filter((page) => {
    const about = page.title + ' ' + (page.description ?? '');
    // Articles with a poster that say they are about a film.
    return page.thumbnail && page.thumbnail.height > page.thumbnail.width * 1.2 &&
      /фільм|film|трилер|драма|комедія|мультф|екраніз|короткометр/i.test(about + ' ' + (page.extract ?? '').slice(0, 160)) &&
      !/soundtrack|саундтрек|роман |відеогра|video game|^list of|^список/i.test(about);
  }).slice(0, 8).map((page) => ({
    title: bare(page.title),
    original: page.langlinks && bare(page.langlinks[0]['*']),
    year: [page.title, page.description, page.extract].join(' ').match(/\b(19|20)\d\d\b/)?.[0],
    by: page.description?.match(/by (.+)$/)?.[1],
    image: page.thumbnail.source,
    description: page.extract || page.description,
    link: `https://${uk ? 'uk' : 'en'}.wikipedia.org/?curid=${page.pageid}`,
  }));
}

export async function findBooks(query: string, signal: AbortSignal): Promise<Found[]> {
  const answer = await json('https://openlibrary.org/search.json?' + new URLSearchParams({
    limit: '16', fields: 'key,title,author_name,first_publish_year,cover_i,first_sentence', q: query,
  }), signal);
  return answer.docs.filter((book: any) => book.cover_i).slice(0, 8).map((book: any) => ({
    title: book.title,
    year: book.first_publish_year ? String(book.first_publish_year) : undefined,
    by: book.author_name?.[0],
    image: `https://covers.openlibrary.org/b/id/${book.cover_i}-L.jpg`,
    description: book.first_sentence?.[0],
    link: 'https://openlibrary.org' + book.key,
  }));
}

/** The address in what was typed, or nothing when it is a name. */
export function asLink(text: string) {
  if (/^https?:\/\/\S+$/i.test(text)) return text;
  return /^(www\.\S+|[\w-]+(\.[\w-]+)*\.[a-z]{2,}\/\S*)$/i.test(text) ? 'https://' + text : undefined;
}

export const readLink = async (link: string, signal: AbortSignal): Promise<Found> =>
  ({ ...await json(through(link), signal), link });

/** The first video YouTube shows for the name, when it can be read. */
export async function findTrailer(item: Found, signal: AbortSignal): Promise<string | undefined> {
  const query = [item.original ?? item.title, item.year, 'official trailer'].filter(Boolean).join(' ');
  const page = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(query);
  return json(through(page), signal).then((info) => info.trailer, () => undefined);
}

/** A poster of another site, taken by the server. */
export async function takePicture(url: string) {
  const response = await fetch(through(url));
  if (!response.ok) throw new Error(String(response.status));
  return response.blob();
}
