import { useSyncExternalStore } from 'react';
import * as board from './strings/board';
import * as parts from './strings/parts';
import * as noteTasks from './strings/noteTasks';
import * as eventNote from './strings/eventNote';
import * as ties from './strings/ties';
import * as repeat from './strings/repeat';
import * as home from './strings/home';
import * as palette from './strings/palette';
import * as selection from './strings/selection';
import * as widgets from './strings/widgets';
import * as widgetItems from './strings/widgetItems';
import * as daily from './strings/daily';
import * as ideas from './strings/ideas';

export type Lang = 'en' | 'uk';
export const langs: Lang[] = ['en', 'uk'];

const core = {
  en: {
    'lang.name': 'English',
    'lang.short': 'EN',
    'lang.switch': 'Switch to Ukrainian',
    'lang.setting': 'Language',
  },
  uk: {
    'lang.name': 'Українська',
    'lang.short': 'UK',
    'lang.switch': 'Перейти на англійську',
    'lang.setting': 'Мова',
  },
};

const en = { ...core.en, ...board.en, ...parts.en, ...repeat.en, ...noteTasks.en, ...eventNote.en, ...ties.en, ...home.en, ...palette.en, ...selection.en, ...widgets.en, ...widgetItems.en, ...ideas.en, ...daily.en };
export type StringKey = keyof typeof en;
const dictionaries: Record<Lang, Record<StringKey, string>> = {
  en,
  uk: { ...core.uk, ...board.uk, ...parts.uk, ...repeat.uk, ...noteTasks.uk, ...eventNote.uk, ...ties.uk, ...home.uk, ...palette.uk, ...selection.uk, ...widgets.uk, ...widgetItems.uk, ...ideas.uk, ...daily.uk },
};

function stored(): Lang {
  try {
    const value = localStorage.getItem('assist-lang');
    if (value === 'en' || value === 'uk') return value;
  } catch {
    // English when browser storage is unavailable.
  }
  return 'en';
}

let lang = stored();
const listeners = new Set<() => void>();
if (typeof document !== 'undefined') document.documentElement.lang = lang;

export const currentLang = () => lang;

export function setLang(next: Lang) {
  if (next === lang) return;
  lang = next;
  document.documentElement.lang = next;
  try {
    localStorage.setItem('assist-lang', next);
  } catch {
    // The choice lasts until reload.
  }
  for (const listener of listeners) listener();
}

/** Translate outside React, e.g. in API helpers. `{name}` in a string is replaced by `params.name`. */
export function translate(key: StringKey, params?: Record<string, string | number>) {
  const text = dictionaries[lang][key] ?? dictionaries.en[key] ?? key;
  return params ? text.replace(/\{(\w+)\}/g, (all, name) => String(params[name] ?? all)) : text;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useLang() {
  return useSyncExternalStore(subscribe, currentLang);
}

/** Use in every component that renders text, so it re-renders when the language changes. */
export function useT() {
  useLang();
  return translate;
}
