// Server texts in the language the web client sends in `X-Assist-Lang`. Other clients get English.
const en = {
  signInRequired: 'Please sign in to continue.',
  originRejected: 'This request origin is not allowed.',
  badCredentials: 'Invalid email or password. Passwords can be up to 128 characters.',
  passwordTooShort: 'Password must be at least {min} characters.',
  tooManyAttempts: 'Too many attempts. Please try again later.',
  accountExists: 'An account with this email already exists.',
  wrongCredentials: 'Incorrect email or password.',
  googleDisabled: 'Google sign-in is not configured.',
  invalidData: 'Invalid data.',
  boardNotFound: 'Board not found.',
  recordNotFound: 'Item not found.',
  changed: 'This was changed elsewhere.',
  invalidTimeZone: 'Invalid time zone.',
  invalidSubscription: 'Invalid notification subscription.',
  invalidPushEndpoint: 'Invalid notification endpoint.',
  invalidPairCode: 'The pairing code is invalid or has expired.',
  deviceNotConfirmed: 'Device not confirmed.',
  invalidNote: 'Invalid note data.',
  templateNotFound: 'Widget template not found.',
  invalidTemplate: 'The template is not valid: {part}.',
  templateInUse: 'A widget still uses this template.',
  emptyItem: 'The entry has no values.',
  tooManyItems: 'A widget holds up to {max} entries.',
  unsupportedImage: 'Only WebP, JPEG, PNG and GIF pictures are accepted.',
  fileTooLarge: 'The file is too large. The limit is 8 MB.',
  defaultBoard: 'Today',
  reminder: 'Reminder',
  reminderAt: '{time} {title}',
  reminderTomorrow: 'tomorrow {time} {title}',
  reminderOpen: 'Not done: {list}',
};
const uk: Record<keyof typeof en, string> = {
  signInRequired: 'Потрібен вхід до акаунта.',
  originRejected: 'Джерело запиту недозволене.',
  badCredentials: 'Некоректна пошта або пароль. Максимальна довжина пароля 128 символів.',
  passwordTooShort: 'Мінімальна довжина пароля {min} символів.',
  tooManyAttempts: 'Забагато спроб. Доступ тимчасово обмежено.',
  accountExists: 'Акаунт із цією поштою вже існує.',
  wrongCredentials: 'Неправильна пошта або пароль.',
  googleDisabled: 'Вхід через Google не налаштовано.',
  invalidData: 'Некоректні дані.',
  boardNotFound: 'Дошку не знайдено.',
  recordNotFound: 'Запис не знайдено.',
  changed: 'Дані вже змінено.',
  invalidTimeZone: 'Некоректний часовий пояс.',
  invalidSubscription: 'Некоректна підписка на сповіщення.',
  invalidPushEndpoint: 'Некоректна адреса для сповіщень.',
  invalidPairCode: 'Код підключення недійсний або прострочений.',
  deviceNotConfirmed: 'Пристрій не підтверджено.',
  invalidNote: 'Некоректні дані замітки.',
  templateNotFound: 'Шаблон віджета не знайдено.',
  invalidTemplate: 'Некоректна частина шаблону: {part}.',
  templateInUse: 'Шаблон ще використовується віджетом.',
  emptyItem: 'Запис не має жодного значення.',
  tooManyItems: 'Максимум записів у віджеті: {max}.',
  unsupportedImage: 'Підтримуються лише зображення WebP, JPEG, PNG і GIF.',
  fileTooLarge: 'Файл завеликий. Обмеження: 8 МБ.',
  defaultBoard: 'Сьогодні',
  reminder: 'Нагадування',
  reminderAt: '{time} {title}',
  reminderTomorrow: 'завтра {time} {title}',
  reminderOpen: 'Не зроблено: {list}',
};

export type Lang = 'en' | 'uk';
export type MessageKey = keyof typeof en;

export const isLang = (value: unknown): value is Lang => value === 'en' || value === 'uk';

export function langOf(req: { headers: Record<string, string | string[] | undefined> }): Lang {
  const value = req.headers['x-assist-lang'];
  return isLang(value) ? value : 'en';
}

export function message(lang: Lang, key: MessageKey, params?: Record<string, string | number>) {
  const text = (lang === 'uk' ? uk : en)[key];
  return params ? text.replace(/\{(\w+)\}/g, (all, name) => String(params[name] ?? all)) : text;
}

/** `{ error }` body in the request's language. */
export const fail = (req: Parameters<typeof langOf>[0], key: MessageKey, params?: Record<string, string | number>) =>
  ({ error: message(langOf(req), key, params) });
