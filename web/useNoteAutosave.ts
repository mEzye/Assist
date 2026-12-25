import { useEffect, useReducer, useRef } from 'react';
import { api, ApiError } from './model';
import type { Note } from './model';
import { carryRewrites } from '../shared/noteTasks';

type Draft = {
  saved: Note;
  note: Note;
  timer?: number;
  writing?: boolean;
  error?: 'conflict' | 'failed' | 'title';
};

const sameText = (first: Note, second: Note) => first.title === second.title && first.body === second.body;
const delay = 450;

export function useNoteAutosave(onSaved: (note: Note, previous: Note) => void) {
  const drafts = useRef(new Map<string, Draft>());
  const [, refresh] = useReducer((value: number) => value + 1, 0);

  function schedule(draft: Draft) {
    window.clearTimeout(draft.timer);
    draft.timer = window.setTimeout(() => void save(draft.note.id), delay);
  }

  async function save(id: string) {
    const draft = drafts.current.get(id);
    if (!draft) return;
    window.clearTimeout(draft.timer);
    draft.timer = undefined;
    if (draft.writing || draft.error === 'conflict') return;
    if (sameText(draft.saved, draft.note)) {
      drafts.current.delete(id);
      refresh();
      return;
    }
    if (!draft.note.title.trim()) {
      draft.error = 'title';
      refresh();
      return;
    }
    const sent = draft.note;
    draft.writing = true;
    draft.error = undefined;
    refresh();
    try {
      const saved = await api<Note>('/notes/' + id, 'PATCH', {
        title: sent.title, body: sent.body, revision: draft.saved.revision,
      });
      onSaved(saved, draft.saved);
      draft.saved = saved;
      if (sameText(draft.note, sent)) drafts.current.delete(id);
      // Typed on while saving: keep the ids and dates the server wrote into the sent text.
      else draft.note = { ...draft.note, body: carryRewrites(sent.body, saved.body, draft.note.body) };
    } catch (error) {
      draft.error = error instanceof ApiError && error.status === 409 ? 'conflict' : 'failed';
    } finally {
      draft.writing = false;
      if (!draft.error && drafts.current.get(id) === draft && draft.timer === undefined) void save(id);
      refresh();
    }
  }

  function edit(previous: Note, note: Note) {
    const draft = drafts.current.get(note.id) ?? { saved: previous, note };
    draft.note = note;
    if (draft.error !== 'conflict') {
      draft.error = undefined;
      schedule(draft);
    }
    drafts.current.set(note.id, draft);
    refresh();
  }

  function pause(id: string) {
    const draft = drafts.current.get(id);
    if (draft?.writing) return false;
    window.clearTimeout(draft?.timer);
    if (draft) draft.timer = undefined;
    return true;
  }

  function discard(id: string) {
    if (!pause(id)) return;
    drafts.current.delete(id);
    refresh();
  }

  useEffect(() => {
    function warn(event: BeforeUnloadEvent) {
      if (drafts.current.size === 0) return;
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  return { drafts: drafts.current, edit, save, pause, discard };
}
