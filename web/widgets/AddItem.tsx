// The small panel that adds a film or a book: one line for a name, a link or an own picture.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, Image, Play, Plus } from 'lucide-react';
import type { WidgetItem } from '../../shared/widgets';
import { useT } from '../i18n';
import type { StringKey } from '../i18n';
import { Button } from '../ice/Button';
import { ice } from '../ice/ice';
import { Popover } from '../Popover';
import { asLink, findBooks, findFilms, findTrailer, readLink, takePicture } from './find';
import type { Found } from './find';
import type { Field } from './fields';
import { isPicture, uploadImage } from './images';
import './adding.css';

/** What is about to be added; `file` is an own picture, shown by `image`. */
type Picked = Found & { file?: Blob };

export function AddItem({ anchor, title, fields, film, add, several, close }: {
  anchor: HTMLElement;
  title: string;
  fields: Field[];
  film: boolean;
  /** Resolves to null when it was not saved. */
  add: (data: WidgetItem['data']) => Promise<string | null>;
  /** More than one picture at once goes straight to the widget. */
  several: (files: File[]) => void;
  close: () => void;
}) {
  const t = useT();
  const [text, setText] = useState('');
  const [found, setFound] = useState<Found[]>();
  const [picked, setPicked] = useState<Picked>();
  const [message, setMessage] = useState<StringKey>();
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dropping, setDropping] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const line = useRef<HTMLInputElement>(null);
  const query = text.trim();

  useEffect(() => {
    setFound(undefined);
    setMessage(undefined);
    setSearching(query.length > 1);
    if (query.length < 2) return;
    const stop = new AbortController(), { signal } = stop;
    const link = asLink(query);
    const timer = setTimeout(async () => {
      try {
        if (link) setPicked(await readLink(link, signal));
        else setFound(await (film ? findFilms : findBooks)(query, signal));
      } catch {
        if (signal.aborted) return;
        setMessage(link ? 'add.refused' : 'add.offline');
      }
      setSearching(false);
    }, link ? 500 : 350);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [query]);

  // The trailer is looked for once a film is chosen; an empty one was not found.
  useEffect(() => {
    if (!film || !picked || picked.file || picked.trailer !== undefined || !picked.title) return;
    const stop = new AbortController();
    void findTrailer(picked, stop.signal).then((trailer) =>
      !stop.signal.aborted && setPicked((now) => now && now.image === picked.image ? { ...now, trailer: trailer ?? '' } : now));
    return () => stop.abort();
  }, [picked?.image]);

  useEffect(() => () => {
    if (picked?.file) URL.revokeObjectURL(picked.image!);
  }, [picked?.image]);

  function own(files: Iterable<File>) {
    const pictures = [...files].filter(isPicture);
    if (pictures.length > 1) {
      several(pictures);
      close();
    } else if (pictures.length)
      setPicked((now) => ({ ...now, title: now?.title ?? '', file: pictures[0], image: URL.createObjectURL(pictures[0]) }));
  }

  function back() {
    setPicked(undefined);
    setMessage(undefined);
    if (asLink(query)) setText('');
    setTimeout(() => line.current?.focus());
  }

  async function save(item: Picked, seen: boolean) {
    setSaving(true);
    setMessage(undefined);
    let picture;
    try {
      const file = item.file ?? (item.image ? await takePicture(item.image) : undefined);
      picture = file && await uploadImage(file);
    } catch {
      setSaving(false);
      setPicked(item);
      return setMessage('add.noPicture');
    }
    const data: WidgetItem['data'] = {};
    const put = (type: Field['type'], value: WidgetItem['data'][string] | undefined, called = /./) => {
      const field = fields.find((other) => other.type === type && called.test(other.key + ' ' + other.label));
      if (field && value !== undefined) data[field.key] = value;
    };
    put('image', picture);
    put('text', item.title.trim() || (picture ? undefined : t('items.untitled')));
    put('check', film ? seen : undefined);
    // Another number, such as a rating, is the user's own.
    put('number', Number(item.year) || undefined, /year|рік/i);
    if (fields.some((field) => field.type === 'link')) {
      const trailer = film ? item.trailer ?? (item.file ? undefined : await findTrailer(item, AbortSignal.timeout(8000))) : undefined;
      put('link', trailer ? 'https://www.youtube.com/watch?v=' + trailer : item.link);
    }
    const id = await add(data);
    setSaving(false);
    if (!id) return;
    setPicked(undefined);
    setText('');
    setTimeout(() => line.current?.focus());
  }

  return createPortal(
    <Popover compact title={title} anchor={anchor} close={close}>
      <div className="adding" data-drop={dropping || undefined}
        onPaste={(event) => {
          if (!event.clipboardData.files.length) return;
          event.preventDefault();
          own(event.clipboardData.files);
        }}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes('Files')) return;
          event.preventDefault();
          setDropping(true);
        }}
        onDragLeave={(event) => !event.currentTarget.contains(event.relatedTarget as Node | null) && setDropping(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDropping(false);
          own(event.dataTransfer.files);
        }}>
        {!picked && (
          <label className="adding-line">
            <input ref={line} data-first="" value={text} spellCheck={false} autoComplete="off" placeholder={t('add.ask')}
              aria-label={t('add.ask')} onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || !query || searching || saving || asLink(query)) return;
                // Nothing like it: the name alone is enough.
                if (found?.[0]) void save(found[0], false);
                else setPicked({ title: query });
              }} />
            {(searching || saving) && <span className="adding-spin" role="status" aria-label={t('add.busy')} />}
          </label>
        )}

        {picked ? (
          <Card key={picked.image} item={picked} film={film} saving={saving} back={back} save={save}
            rename={(name) => setPicked({ ...picked, title: name })} picture={() => picker.current?.click()} />
        ) : found?.length ? (
          <ul className="adding-found">
            {found.map((item) => (
              <li key={item.link}>
                <button type="button" className="adding-hit" onClick={() => setPicked(item)}>
                  <img src={item.image} alt="" loading="lazy" referrerPolicy="no-referrer" />
                  <b>{item.title}</b>
                  <small>{[item.year, film ? undefined : item.by].filter(Boolean).join(' · ')}</small>
                </button>
                <button type="button" className="adding-now ice-glass" disabled={saving} title={t('add.now', { name: item.title })}
                  aria-label={t('add.now', { name: item.title })} onClick={() => void save(item, false)}>
                  <Plus size={16} />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {(message || found && !found.length) && <p className="adding-message" role="alert">{t(message ?? 'add.nothing')}</p>}

        {!picked && (
          <Button className="adding-own" onClick={() => picker.current?.click()}>
            <Image size={16} />
            {t('add.own')}
            <small>{t('add.ownHint')}</small>
          </Button>
        )}
        <input ref={picker} type="file" accept="image/*" multiple hidden onChange={(event) => {
          own(event.target.files ?? []);
          event.target.value = '';
        }} />
      </div>
    </Popover>,
    document.body,
  );
}

/** What was found, to look at before it goes on the shelf. */
function Card({ item, film, saving, back, save, rename, picture }: {
  item: Picked;
  film: boolean;
  saving: boolean;
  back: () => void;
  save: (item: Picked, seen: boolean) => void;
  rename: (name: string) => void;
  picture: () => void;
}) {
  const t = useT();
  const [playing, setPlaying] = useState(false);
  const trailer = film && !item.file && item.trailer !== '';
  return (
    <div className="adding-card" data-trailer={trailer || undefined} data-playing={playing || undefined}>
      <button type="button" className="adding-back ice-glass" aria-label={t('add.back')} onClick={back}>
        <ChevronLeft size={18} />
      </button>
      {trailer && (
        <div className="adding-tv" style={item.trailer ? { backgroundImage: `url(https://i.ytimg.com/vi/${item.trailer}/hqdefault.jpg)` } : undefined}>
          {playing ? (
            <iframe title={t('add.play')} allow="autoplay; encrypted-media; fullscreen" referrerPolicy="strict-origin-when-cross-origin"
              src={`https://www.youtube-nocookie.com/embed/${item.trailer}?autoplay=1&rel=0`} />
          ) : item.trailer && (
            <button type="button" className="adding-play ice-glass" aria-label={t('add.play')} onClick={() => setPlaying(true)}>
              <Play size={20} fill="currentColor" />
            </button>
          )}
        </div>
      )}
      <div className="adding-about">
        <button type="button" className="adding-poster" onClick={picture}>
          {item.image && <img src={item.image} alt="" referrerPolicy="no-referrer" />}
          <span>{t('add.other')}</span>
        </button>
        <div>
          <input data-first="" autoFocus={!item.title} value={item.title} maxLength={500} placeholder={t('add.name')}
            aria-label={t('add.name')} onChange={(event) => rename(event.target.value)}
            onKeyDown={(event) => event.key === 'Enter' && !saving && save(item, false)} />
          <p>{[item.year, item.by].filter(Boolean).join(' · ')}</p>
        </div>
        {item.description && <p className="adding-description">{item.description}</p>}
      </div>
      <div className="adding-actions" data-ice="group" ref={ice}>
        {film && (
          <button type="button" className="ice-cell" data-text="" disabled={saving} onClick={() => save(item, true)}>
            {t('add.seen')}
          </button>
        )}
        <button type="button" className="ice-cell" data-text="" data-main="" disabled={saving} onClick={() => save(item, false)}>
          {t(film ? 'add.later' : 'add.shelf')}
        </button>
      </div>
    </div>
  );
}
