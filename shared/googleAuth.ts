export const googleAuthMessages = {
  expired: 'Сесія входу через Google завершилася.',
  cancelled: 'Доступ до Google не надано.',
  failed: 'Не вдалося підтвердити доступ Google.',
} as const;

export type GoogleAuthResult = keyof typeof googleAuthMessages;
