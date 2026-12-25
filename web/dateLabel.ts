import { currentLang, translate } from './i18n';
import { dateKey, localDate, moveDay } from './model';

/** "Today", "Tomorrow" or a short date in the current language. */
export function dateLabel(date: string) {
  const today = dateKey();
  if (date === today) return translate('noteTasks.today');
  if (date === moveDay(today, 1)) return translate('noteTasks.tomorrow');
  if (date === moveDay(today, -1)) return translate('noteTasks.yesterday');
  return new Intl.DateTimeFormat(currentLang() === 'uk' ? 'uk-UA' : 'en-GB', {
    weekday: 'short', day: 'numeric', month: 'short',
    ...(date.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
  }).format(localDate(date));
}
