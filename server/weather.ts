// Weather of a place from Open-Meteo. Only the place and its coordinates go out; answers are kept in memory.
import type { FastifyInstance } from 'fastify';
import { readPlace } from '../shared/place.js';

export type Weather = {
  name: string;
  now: { temperature: number; feels: number; wind: number; code: number; day: boolean };
  /** The full hours left of today, as the place's clock counts them. */
  hours: { hour: number; temperature: number; code: number; day: boolean }[];
  tomorrow: { min: number; max: number; code: number };
};

const keep = 20 * 60_000;
const timeout = 6000;
const cacheLimit = 200;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const within = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && value >= min && value <= max;
const isTemperature = (value: unknown): value is number => within(value, -100, 70);
const isCode = (value: unknown): value is number => Number.isInteger(value) && within(value, 0, 99);
const isStamp = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value);

/** The first place of a geocoding reply: null when there is none, an error when the reply is not one. */
export function readFound(reply: unknown): { name: string; latitude: number; longitude: number } | null {
  if (!isRecord(reply) || reply.error) throw new Error('geocoding');
  if (reply.results === undefined) return null;
  const first: unknown = Array.isArray(reply.results) ? reply.results[0] : undefined;
  if (!isRecord(first) || typeof first.name !== 'string' || !within(first.latitude, -90, 90) || !within(first.longitude, -180, 180))
    throw new Error('geocoding');
  return { name: first.name.slice(0, 80), latitude: first.latitude, longitude: first.longitude };
}

/** A forecast reply as the widget shows it; an error when a part is missing or makes no sense. */
export function readForecast(reply: unknown): Omit<Weather, 'name'> {
  const wrong = () => new Error('forecast');
  if (!isRecord(reply) || !isRecord(reply.current) || !isRecord(reply.hourly) || !isRecord(reply.daily)) throw wrong();
  const { current, hourly, daily } = reply;
  const { time, temperature_2m: temperature, apparent_temperature: feels, wind_speed_10m: wind, weather_code: code } = current;
  if (!isStamp(time) || !isTemperature(temperature) || !within(feels, -130, 90) || !within(wind, 0, 500) || !isCode(code))
    throw wrong();
  const column = (source: Record<string, unknown>, key: string) => {
    const values = source[key];
    if (!Array.isArray(values)) throw wrong();
    return values as unknown[];
  };
  const stamps = column(hourly, 'time');
  const temperatures = column(hourly, 'temperature_2m');
  const codes = column(hourly, 'weather_code');
  const days = column(hourly, 'is_day');
  const hours: Weather['hours'] = [];
  stamps.forEach((stamp, index) => {
    if (!isStamp(stamp) || stamp.slice(0, 10) !== time.slice(0, 10) || stamp <= time) return;
    const value = temperatures[index];
    const hourCode = codes[index];
    if (!isTemperature(value) || !isCode(hourCode)) return;
    hours.push({ hour: Number(stamp.slice(11, 13)), temperature: value, code: hourCode, day: days[index] === 1 });
  });
  const min = column(daily, 'temperature_2m_min')[1];
  const max = column(daily, 'temperature_2m_max')[1];
  const tomorrow = column(daily, 'weather_code')[1];
  if (!isTemperature(min) || !isTemperature(max) || !isCode(tomorrow)) throw wrong();
  return {
    now: { temperature, feels, wind, code, day: current.is_day === 1 },
    hours,
    tomorrow: { min, max, code: tomorrow },
  };
}

async function ask(url: string, query: Record<string, string>) {
  const response = await fetch(`${url}?${new URLSearchParams(query)}`, { signal: AbortSignal.timeout(timeout) });
  if (!response.ok) throw new Error('open-meteo ' + response.status);
  return response.json() as Promise<unknown>;
}

const cache = new Map<string, { at: number; value: Promise<Weather | null> }>();

async function load(place: string): Promise<Weather | null> {
  // A name typed in Cyrillic is only found in a Cyrillic language; the letters themselves choose it.
  const found = readFound(await ask('https://geocoding-api.open-meteo.com/v1/search', {
    name: place, count: '1', language: /\p{Script=Cyrillic}/u.test(place) ? 'uk' : 'en',
  }));
  if (!found) return null;
  const reply = await ask('https://api.open-meteo.com/v1/forecast', {
    latitude: String(found.latitude),
    longitude: String(found.longitude),
    current: 'temperature_2m,apparent_temperature,weather_code,wind_speed_10m,is_day',
    hourly: 'temperature_2m,weather_code,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min',
    temperature_unit: 'celsius',
    wind_speed_unit: 'kmh',
    timezone: 'auto',
    forecast_days: '2',
  });
  return { name: found.name, ...readForecast(reply) };
}

/** Null when there is no such place. A failure is not kept, so the next call tries again. */
function weatherOf(place: string) {
  const key = place.toLowerCase();
  const old = cache.get(key);
  if (old && Date.now() - old.at < keep) return old.value;
  cache.delete(key);
  if (cache.size >= cacheLimit) cache.delete(cache.keys().next().value!);
  const value = load(place);
  cache.set(key, { at: Date.now(), value });
  value.catch(() => cache.delete(key));
  return value;
}

export function registerWeather(app: FastifyInstance, requireUser: (req: any, reply: any) => Promise<unknown>) {
  app.get('/api/weather', async (req: any, reply) => {
    if (!(await requireUser(req, reply))) return reply;
    const place = readPlace(req.query.place);
    if (!place) return reply.code(400).send({});
    try {
      return await weatherOf(place) ?? reply.code(404).send({});
    } catch {
      return reply.code(502).send({});
    }
  });
}
