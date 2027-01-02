import { useLang } from '../../i18n';
import { localDate } from '../../model';

/** "Thursday, 31 December" in the reader's language. */
export function useDayTitle(day: string) {
  const lang = useLang();
  return new Intl.DateTimeFormat(lang === 'uk' ? 'uk' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
    .format(localDate(day));
}
