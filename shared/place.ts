// The place a weather widget keeps: a short name a person typed. Pure, used by the server and the web.

/** Null when it cannot be the name of a place. */
export function readPlace(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const place = value.trim().replace(/\s+/g, ' ');
  return place.length >= 2 && place.length <= 80 && !/\p{C}/u.test(place) ? place : null;
}

/** The only settings of a weather widget: nothing yet, or its place. */
export function validWeatherSettings(settings: unknown) {
  if (typeof settings !== 'object' || settings === null || Array.isArray(settings)) return false;
  const keys = Object.keys(settings);
  return !keys.length || keys.length === 1 && keys[0] === 'place' &&
    readPlace((settings as { place?: unknown }).place) === (settings as { place?: unknown }).place;
}
