// The weather of one place: now, the rest of the day in a few steps, and tomorrow. The server asks for it.
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import {
  Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudMoon, CloudRain, CloudSnow, CloudSun, MapPin, Moon, Sun,
} from 'lucide-react';
import { readPlace } from '../../../shared/place';
import type { PlacedWidget } from '../../../shared/widgets';
import type { Weather } from '../../../server/weather';
import { useT } from '../../i18n';
import { ice } from '../../ice/ice';
import type { StringKey } from '../../i18n';
import { api, ApiError, clockText, dateKey } from '../../model';
import { describeWidget } from '../registry';
import type { WidgetProps } from '../registry';
import { WidgetFrame } from '../WidgetFrame';
import { useDaily } from './context';
import { useNow } from './useNow';
import './daily.css';

/** WMO weather codes, as Open-Meteo gives them. */
function sky(code: number, day: boolean): { icon: typeof Sun; name: StringKey } {
  if (code === 0) return { icon: day ? Sun : Moon, name: 'weather.clear' };
  if (code <= 2) return { icon: day ? CloudSun : CloudMoon, name: 'weather.partly' };
  if (code === 3) return { icon: Cloud, name: 'weather.cloudy' };
  if (code <= 48) return { icon: CloudFog, name: 'weather.fog' };
  if (code <= 57) return { icon: CloudDrizzle, name: 'weather.drizzle' };
  if (code <= 67 || code >= 80 && code <= 82) return { icon: CloudRain, name: 'weather.rain' };
  if (code <= 77 || code === 85 || code === 86) return { icon: CloudSnow, name: 'weather.snow' };
  return { icon: CloudLightning, name: 'weather.storm' };
}

const degrees = (value: number) => (Math.round(value) || 0) + '°';
const failure = (error: unknown): StringKey =>
  error instanceof ApiError && (error.status === 404 || error.status === 400) ? 'weather.notFound' : 'weather.noAnswer';
/** The last answers, so that coming back to a board shows the weather at once. */
const known = new Map<string, Weather>();
async function ask(place: string) {
  const weather = await api<Weather>('/weather?place=' + encodeURIComponent(place));
  known.set(place, weather);
  return weather;
}

/** Asks before the widget is on the screen. */
export async function warm(widget: PlacedWidget) {
  const place = readPlace(widget.settings.place);
  if (place) await ask(place);
}

export default function WeatherWidget({ widget, tile, compact, onCollapse }: WidgetProps) {
  const t = useT();
  const { saveSettings } = useDaily();
  const place = readPlace(widget.settings.place);
  const now = useNow();
  // Asked again every 20 minutes and on a new day.
  const stamp = dateKey(now) + ':' + Math.floor(now.getTime() / (20 * 60_000));
  const [answer, setAnswer] = useState<{ place: string; weather?: Weather; error?: StringKey } | undefined>(
    () => place && known.has(place) ? { place, weather: known.get(place) } : undefined);
  const [changing, setChanging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<StringKey>();
  const { title, collapseLabel } = describeWidget(widget.id, [widget], []);
  const current = answer && answer.place === place ? answer : undefined;
  const weather = current?.weather;

  useEffect(() => {
    if (!place) return;
    let left = false;
    ask(place).then(
      (result) => { if (!left) setAnswer({ place, weather: result }); },
      // What was shown stays when a later refresh fails.
      (error) => { if (!left) setAnswer((old) => old?.place === place && old.weather ? old : { place, error: failure(error) }); },
    );
    return () => { left = true; };
  }, [place, stamp]);

  /** A place is saved only after the service knew it. */
  async function choose(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const typed = readPlace(new FormData(event.currentTarget).get('place'));
    if (!typed) return setWrong('weather.notFound');
    setBusy(true);
    setWrong(undefined);
    try {
      const result = await ask(typed);
      if (await saveSettings(widget.id, { place: typed })) {
        setAnswer({ place: typed, weather: result });
        setChanging(false);
      }
    } catch (error) {
      setWrong(failure(error));
    }
    setBusy(false);
  }

  const form = !compact && (!place || changing);
  // Every third hour is enough to see how the day goes on.
  const steps = weather?.hours.filter((item) => item.hour % 3 === 0).slice(0, 4) ?? [];
  const Now = weather && sky(weather.now.code, weather.now.day);
  const Next = weather && sky(weather.tomorrow.code, true);

  return (
    <WidgetFrame id={widget.id} title={title} subtitle={weather?.name ?? place ?? undefined} aria-label={title} tile={tile}
      collapseLabel={collapseLabel} onCollapse={compact ? undefined : onCollapse}
      actions={!compact && place && !changing && (
        <div data-ice="group" data-hover="" ref={ice}>
          <button type="button" className="ice-cell" aria-label={t('weather.change')} title={t('weather.change')}
            onClick={() => { setWrong(undefined); setChanging(true); }}>
            <MapPin size={18} />
          </button>
        </div>
      )}>
      <div className="widget-body daily-body weather">
        {form ? (
          <form className="weather-place" onSubmit={(event) => void choose(event)}
            onKeyDown={(event) => { if (event.key === 'Escape' && place) setChanging(false); }}>
            <input name="place" aria-label={t('weather.city')} placeholder={t('weather.city')} defaultValue={place ?? ''}
              maxLength={80} autoComplete="off" enterKeyHint="search" autoFocus={changing} readOnly={busy} />
            {wrong && <p role="alert">{t(wrong)}</p>}
          </form>
        ) : weather && Now && Next ? (
          <div className="weather-now-and-next">
            <div className="weather-now">
              <Now.icon size={38} strokeWidth={1.6} aria-hidden="true" />
              <strong>{degrees(weather.now.temperature)}</strong>
              <p>
                <span>{t(Now.name)}</span>
                <span>{t('weather.feels', { value: degrees(weather.now.feels) })}</span>
                <span>{t('weather.wind', { value: Math.round(weather.now.wind) })}</span>
              </p>
            </div>
            {steps.length > 0 && (
              <ul className="weather-steps">
                {steps.map((step) => {
                  const { icon: Icon, name } = sky(step.code, step.day);
                  return (
                    <li key={step.hour}>
                      <span>{clockText(step.hour * 60)}</span>
                      <Icon size={18} aria-label={t(name)} />
                      <strong>{degrees(step.temperature)}</strong>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="weather-tomorrow">
              <span>{t('weather.tomorrow')}</span>
              <Next.icon size={16} aria-label={t(Next.name)} />
              <span>{degrees(weather.tomorrow.min)} … {degrees(weather.tomorrow.max)}</span>
            </p>
          </div>
        ) : (
          <p className="daily-empty" role="status">
            {current?.error ? t(current.error) : place ? t('weather.loading') : ''}
          </p>
        )}
      </div>
    </WidgetFrame>
  );
}
